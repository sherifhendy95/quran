// يبني ملفات data/ من المصادر الأصلية.
// الاستخدام: node tools/build-data.mjs <مجلد المصادر>
// المصادر: hafs.json (@quran.ws/text) ، muyassar/1..114.json (QUL 38) ، playwright + Chrome لقياس عرض السطور
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const src = path.resolve(process.argv[2] ?? 'sources');
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const q = read(path.join(src, 'hafs.json'));
const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

// الكلمات مع علامات الوقف والسجدة والأحزاب كما في الإصدار
const marks = {};
for (const [i, t] of q.marks) (marks[i] ??= []).push(q.mark_types[t]);
const words = q.words.map((w, i) => {
  for (const m of marks[i] ?? []) w = m.side === 'after' ? w + m.sign : `${m.sign} ${w}`;
  return w;
});
const at = (list, i) => list[i + 1] ?? words.length;

// رقم الآية عند آخر كلمة فيها
const endNo = {};
q.surahs.forEach((s) => {
  for (let k = 0; k < s.ayah_count; k++) endNo[at(q.ayah_starts, s.first_ayah + k) - 1] = k + 1;
});
const lines = q.line_starts.map((l, i) => {
  const out = [];
  for (let j = l; j < at(q.line_starts, i); j++) out.push(words[j] + (endNo[j] ? `\u00a0\u06dd${ar(endNo[j])}` : ''));
  return out.join(' ');
});

// قياس العرض الطبيعي لكل سطر بوحدة em/100
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const page = await browser.newPage();
const font = fs.readFileSync(path.join(root, 'fonts/UthmanicHafs-v3.ttf')).toString('base64');
await page.setContent(`<style>@font-face{font-family:H;src:url(data:font/ttf;base64,${font})}body{font:100px H;direction:rtl}span{white-space:nowrap}</style><div id=a></div>`);
await page.evaluate(() => document.fonts.load('100px H', 'بسم'));
const widths = await page.evaluate((L) => {
  const a = document.getElementById('a'), r = [];
  for (let k = 0; k < L.length; k += 500) {
    a.innerHTML = L.slice(k, k + 500).map(x => `<div><span>${x}</span></div>`).join('');
    for (const s of a.querySelectorAll('span')) r.push(Math.round(s.getBoundingClientRect().width));
  }
  return r;
}, lines);
await browser.close();

// أرباع الأحزاب: 240 ربعًا
const { HafsLists } = await import(path.join(src, 'quran-meta/dist/hafs.js'));
const quarters = HafsLists.HizbQuarterList.slice(1, 241).map(id => id - 1);
// علامة ۞ في المصحف عند الحجر 49 (نبئ عبادي)، والقائمة المستوردة تضعها عند 50
quarters[quarters.indexOf(1851)] = 1850;
const divisionMarks = q.marks.filter(m => q.mark_types[m[1]].kind === 'division').map(([w]) => q.ayah_starts.indexOf(w));
const surahFirst = new Set(q.surahs.map(s => s.first_ayah));
for (const a of divisionMarks) if (!quarters.includes(a)) throw new Error(`علامة ربع بلا مقابل: ${a}`);
for (const a of quarters) if (!divisionMarks.includes(a) && !surahFirst.has(a)) throw new Error(`ربع بلا علامة: ${a}`);

// الرسم الإملائي (للبحث فقط): آيات لا يغطيها المصدر، من hafsData_v18 لمجمع الملك فهد
const plain = q.rasm_imlai.map(w => w ?? '');
const plainFix = {
  358: 'ها~أنتم هؤلاء حاججتم فيما لكم به علم فلم تحاجون فيما ليس لكم به علم والله يعلم وأنتم لا تعلمون',
  601: 'ها~أنتم هؤلاء جادلتم عنهم في الحياة الدنيا فمن يجادل الله عنهم يوم القيامة أم من يكون عليهم وكيلا',
  3178: 'وتفقد الطير فقال ما لي لا أرى الهدهد أم كان من الغائبين',
  3299: 'فلما جاءهم الحق من عندنا قالوا لولا أوتي مثل ما أوتي موسى أو~لم يكفروا بما أوتي موسى من قبل قالوا سحران تظاهرا وقالوا إنا بكل كافرون',
  3726: 'وما لي لا أعبد الذي فطرني وإليه ترجعون',
  4342: 'أو~من ينشأ في الحلية وهو في الخصام غير مبين',
};
for (const [a, text] of Object.entries(plainFix)) {
  const from = q.ayah_starts[a], n = at(q.ayah_starts, +a) - from, t = text.split(' ');
  if (t.length !== n) throw new Error(`عدد كلمات غير مطابق: ${a}`);
  t.forEach((w, k) => { plain[from + k] = w.replace('~', ' '); });
}
if (plain.some(w => !w)) throw new Error('كلمات بلا رسم إملائي');

const sajdas = q.marks.filter(m => q.mark_types[m[1]].kind === 'sajdah')
  .map(([w]) => { let i = q.ayah_starts.findIndex(a => a > w); return (i < 0 ? 6236 : i) - 1; });

fs.writeFileSync(path.join(root, 'data/quran.json'), JSON.stringify({
  words: words.join('|'), plain: plain.join('|'),
  ayahs: q.ayah_starts, lines: q.line_starts, pages: q.page_starts, juz: q.juz_starts, quarters, sajdas, widths,
  surahs: q.surahs.map(s => ({ name: s.name_ar, makki: s.revelation === 'makki', count: s.ayah_count, first: s.first_ayah })),
}));

// التفسير الميسر: التفسير منفصل عن مقدمة السورة
const tafsir = [], intro = {};
const base = s => s.normalize('NFD').replace(/[^\u0621-\u064a\u0671]/g, '').replace(/[ٱأإآ]/g, 'ا').replace(/\u0640/g, '');
const keys = words.map(base);
let fixed = 0; const loose = [];
// الاقتباسات القرآنية داخل التفسير تُستبدل بنص المصحف نفسه حتى لا يسقط منها تشكيل
const quote = (m, inner) => {
  const w = inner.trim().split(/\s+/).map(base);
  for (let i = 0; i <= keys.length - w.length; i++) {
    if (w.every((x, k) => keys[i + k] === x)) { fixed++; return `﴿${words.slice(i, i + w.length).join(' ').replace('۞ ', '')}﴾`; }
  }
  loose.push(m); return m.replace(' ۞', '').replace(/﴿\s+/, '﴿').replace(/\s+﴾/, '﴾');
};
for (let s = 1; s <= 114; s++) {
  for (const a of read(path.join(src, `muyassar/${s}.json`))) {
    let t = a.text.trim();
    let cut = t.indexOf('[التفسير]'), skip = 9;
    if (s === 5 && a.ayah === 1 && cut < 0) { cut = t.lastIndexOf('\n\n'); skip = 0; }
    if (cut >= 0) { if (a.ayah === 1) intro[s] = t.slice(0, cut).trim(); t = t.slice(cut + skip).trim(); }
    tafsir.push(t.replace(/﴿([^﴾]*)﴾/g, quote));
  }
}
fs.writeFileSync(path.join(root, 'data/tafsir.json'), JSON.stringify({ tafsir, intro }));
console.log({ words: words.length, lines: lines.length, tafsir: tafsir.length, intro: Object.keys(intro).length,  fixed, loose });
