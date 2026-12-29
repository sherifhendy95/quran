// node tools/test.mjs — اختبارات البيانات وحساب الورد والبحث
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as W from '../js/wird.js';
import * as K from '../js/quran.js';
const root = path.resolve(import.meta.dirname, '..');
const json = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const Q = K.init(json('data/quran.json')), T = json('data/tafsir.json');

// البيانات
assert.equal(Q.ayahs.length, 6236); assert.equal(Q.surahs.length, 114); assert.equal(Q.pages.length, 604);
assert.equal(Q.surahs.reduce((n, s) => n + s.count, 0), 6236);
assert.equal(Q.words.length, Q.plain.length); assert.equal(Q.quarters.length, 240); assert.equal(Q.sajdas.length, 15);
assert.equal(Q.lines.length, Q.widths.length);
assert.equal(T.tafsir.length, 6236); assert.ok(T.tafsir.every(t => t.length > 10)); assert.equal(Object.keys(T.intro).length, 114);
for (let p = 1; p <= 604; p++) { // كل صفحة 15 سطرًا بعناوين السور والبسملة، والصفحتان 1 و2 ثمانية
  const e = Q.pages[p] ?? Q.words.length;
  let n = Q.lines.filter(l => l >= Q.pages[p - 1] && l < e).length;
  Q.surahs.forEach((s, i) => { const w = Q.ayahs[s.first]; if (w >= Q.pages[p - 1] && w < e) { assert.ok(Q.lines.includes(w)); n += i === 0 || i === 8 ? 1 : 2; } });
  assert.equal(n, p < 3 ? 8 : 15, `page ${p}`);
}
assert.equal(K.pageOf(Q.surahFirst[17]), 293); // الكهف
assert.equal(K.juzStartPage(30), 582); assert.equal(K.juzOfPage(604), 30);
assert.equal(K.ayahRef(261), 'سورة البَقَرَة، الآية ٢٥٥');

// مقارنة مستقلة مع إصدار مجمع الملك فهد 18 إن وُجد
const ref = process.argv[2];
if (ref) {
  const norm = s => [...s.normalize('NFC').replace(/[\s\u00a0٠-٩\u0640\u200f]/g, '').replace(/\u08f0/g, '\u0657').replace(/\u08f1/g, '\u065e').replace(/\u08f2/g, '\u0656')].sort().join('');
  const v18 = JSON.parse(fs.readFileSync(ref, 'utf8').replace(/^\uFEFF/, ''));
  const diff = v18.filter((a, i) => norm(a.aya_text) !== norm(K.ayahText(i))).map(a => `${a.sora}:${a.aya_no}`);
  assert.deepEqual(diff, ['11:41', '52:37']); // اختلاف ترميز الإمالة، وموضع السين الصغيرة
  assert.ok(v18.every((a, i) => a.page === K.pageOf(i)));
  console.log('مطابق لإصدار 18 في', 6236 - diff.length, 'آية');
}

// الورد
const D = '2026-03-01', day = n => W.addDays(D, n);
let k = W.newKhatma({ mode: 'days', days: 30 }, 1, D), w = W.wirdFor(k, D);
assert.equal(w.pages.length, 21); assert.equal(w.next, 1); assert.equal(w.finish, day(28));
w.pages.slice(0, 5).forEach(p => { k.read[p] = D; });
w = W.wirdFor(k, D); assert.equal(w.pages.length, 21); assert.equal(w.done.length, 5); assert.equal(w.next, 6); assert.ok(!w.complete);
w = W.wirdFor(k, day(3)); assert.equal(w.pages[0], 6); assert.equal(w.pages.length, Math.ceil(599 / 27)); // الفائت يُوزع
for (let d = 0, kk = W.newKhatma({ mode: 'days', days: 30 }, 1, D); d < 30; d++) { // الالتزام يختم في الموعد
  const x = W.wirdFor(kk, day(d)); x.pages.forEach(p => { kk.read[p] = day(d); });
  if (d === 29) assert.ok(W.wirdFor(kk, day(d)).khatmaDone);
}
w = W.wirdFor(k, day(40)); assert.equal(w.pages.length, 21); // بعد الموعد يعود للمعدل الأصلي
k = W.newKhatma({ mode: 'pages', pages: 10 }, 101, D); w = W.wirdFor(k, D);
assert.deepEqual([w.pages[0], w.pages.length, w.readCount], [101, 10, 100]);
for (let p = 101; p <= 600; p++) k.read[p] = D;
w = W.wirdFor(k, day(1)); assert.deepEqual(w.pages, [601, 602, 603, 604]);
// عدد صفحات اليوم يُحسب من عدد الأيام وحده
for (const [days, n] of [[7, 87], [10, 61], [15, 41], [20, 31], [30, 21], [60, 11], [90, 7], [604, 1]]) assert.equal(W.wirdFor(W.newKhatma({ mode: 'days', days }, 1, D), D).target, n);
// من تاريخ إلى تاريخ: الطرفان محسوبان، وقبل البداية يبقى الورد كما سيكون في أول يوم
const dp = W.datesPlan(D, day(14)); assert.equal(dp.days, 15); assert.equal(W.datesPlan(D, D).days, 1);
k = W.newKhatma(dp, 1, day(-10)); assert.equal(k.start, D);
w = W.wirdFor(k, day(-10)); assert.deepEqual([w.early, w.target, w.daysLeft, w.finish], [true, 41, 15, day(14)]);
w = W.wirdFor(k, D); assert.deepEqual([w.early, w.target, w.finish], [false, 41, day(14)]);
w = W.wirdFor(k, day(14)); assert.deepEqual([w.daysLeft, w.target], [1, 604]);
k = W.newKhatma(W.datesPlan(day(-5), day(14)), 1, D); assert.equal(W.wirdFor(k, D).target, 41); // بداية ماضية: الباقي من اليوم
// بتلة لكل يوم: مجموعها صفحات الخطة، ومن التزم امتلأت بتلاته حتى يومه
for (const days of [1, 7, 15, 30, 90, 604]) {
  const kk = W.newKhatma({ mode: 'days', days }, 1, D); let pt = W.petals(kk, D);
  assert.deepEqual([pt.days.length, pt.now, pt.days.reduce((s, x) => s + x.size, 0)], [days, 1, 604]);
  for (let d = 0; d < days; d++) { W.wirdFor(kk, day(d)).pages.forEach((p) => { kk.read[p] = day(d); }); pt = W.petals(kk, day(d)); assert.equal(pt.now, d + 1); assert.ok(pt.days.slice(0, d + 1).every(x => x.done === x.size), `${days}/${d}`); }
  assert.ok(pt.days.every(x => x.done === x.size)); assert.equal(W.petals(kk, day(days)).now, 0);
}
k = W.newKhatma({ mode: 'pages', pages: 10 }, 59, D); assert.deepEqual([W.petals(k, D).days.length, W.petals(k, D).days.at(-1).size], [55, 6]);
for (let p = 59; p <= 72; p++) k.read[p] = D;
assert.deepEqual([W.petals(k, D).now, W.petals(k, D).days.slice(0, 3).map(x => x.done)], [2, [10, 4, 0]]);
// ما يُقرأ اليوم في أي موضع يُحسب من ورد اليوم، والعدد لا يتغير أثناء اليوم
k = W.newKhatma({ mode: 'days', days: 30 }, 1, D);
for (let p = 49; p <= 58; p++) k.read[p] = D;
w = W.wirdFor(k, D); assert.deepEqual([w.target, w.pages.length, w.done.length, w.next, w.todo.at(-1), w.complete], [21, 21, 10, 1, 11, false]);
let o = W.outline(w, k); assert.deepEqual([o.span[0], o.span.at(-1), o.skip, o.apart], [1, 11, [], [[49, 58]]]);
for (let p = 1; p <= 14; p++) k.read[p] = D;
w = W.wirdFor(k, D); assert.deepEqual([w.done.length, w.todo.length, w.complete, w.next], [24, 0, true, null]);
k = W.newKhatma({ mode: 'pages', pages: 5 }, 1, D); k.read[3] = D; w = W.wirdFor(k, day(1)); o = W.outline(w, k);
assert.deepEqual([w.pages, o.skip, o.apart], [[1, 2, 4, 5, 6], [[3, 3]], []]);
assert.equal(W.streak({ [day(0)]: { d: 1 }, [day(1)]: { d: 1 } }, day(2)), 2);
assert.equal(W.streak({ [day(0)]: { d: 1 } }, day(2)), 0);
assert.equal(W.daysBetween('2026-03-28', '2026-03-30'), 2);

// الخطط المقسومة: كل يوم ينتهي بآخر سورة، أو جزء، أو حزب، أو بنصف حزب الصحابة أو ثلثه
{
  const ends = starts => starts.map(a => (Q.pages.includes(Q.ayahs[a]) ? K.pageOf(a) - 1 : K.pageOf(a))), C = W.CUTS;
  const surahEnds = new Set([...ends(Q.surahFirst.slice(1)), 604]);
  for (const n of [3, 5, 7, 10, 15]) assert.ok(C[n].every(p => surahEnds.has(p)), `cut ${n}`);
  assert.deepEqual(C[7], [...ends([4, 9, 16, 25, 36, 49].map(s => Q.surahFirst[s])), 604]); // المائدة، يونس، الإسراء، الشعراء، الصافات، ق
  assert.deepEqual(C[30], [...ends(Array.from({ length: 29 }, (_, i) => K.juzStartAyah(i + 2))), 604]);
  assert.deepEqual(C[60], [...ends(Array.from({ length: 59 }, (_, i) => K.hizbStart(i + 2))), 604]);
  assert.deepEqual([C[14].filter((_, i) => i % 2), C[21].filter((_, i) => i % 3 === 2)], [C[7], C[7]]);
  for (const [n, c] of Object.entries(C)) {
    const plan = { mode: 'days', days: +n, cut: true }, kk = W.newKhatma(plan, 1, D);
    assert.equal(c.length, +n); assert.ok(c.every((p, i) => p > (c[i - 1] ?? 0))); assert.equal(c.at(-1), 604);
    for (let d = 0; d < n; d++) { // من التزم قرأ قسم كل يوم وختم في موعده
      const x = W.wirdFor(kk, day(d)); assert.deepEqual([x.pages[0], x.pages.at(-1), x.finish], [(c[d - 1] ?? 0) + 1, c[d], day(n - 1)]);
      x.pages.forEach((p) => { kk.read[p] = day(d); }); assert.ok(W.wirdFor(kk, day(d)).complete);
      const pt = W.petals(kk, day(d)); assert.equal(pt.now, d + 1); assert.ok(pt.days[d].done === pt.days[d].size);
    }
    assert.ok(W.wirdFor(kk, day(n - 1)).khatmaDone);
  }
  const plan = { mode: 'days', days: 7, cut: true }; let kk = W.newKhatma(plan, 1, D), x = W.wirdFor(kk, day(1));
  assert.deepEqual([x.pages[0], x.pages.at(-1), x.finish], [1, 207, day(6)]); // يوم فائت يُضاف إلى التالي
  for (let p = 1; p <= 150; p++) kk.read[p] = D; // سبق خطته
  x = W.wirdFor(kk, D); assert.ok(x.complete); x = W.wirdFor(kk, day(1)); assert.deepEqual([x.pages[0], x.pages.at(-1)], [151, 207]);
  for (let p = 151; p <= 207; p++) kk.read[p] = D;
  x = W.wirdFor(kk, day(1)); assert.deepEqual([x.pages[0], x.pages.at(-1), x.finish], [208, 281, day(5)]);
  x = W.wirdFor(kk, day(20)); assert.deepEqual([x.pages[0], x.pages.at(-1), x.daysLeft < 1], [208, 281, true]);
  kk = W.newKhatma(plan, 300, D); x = W.wirdFor(kk, D); assert.deepEqual([x.pages[0], x.pages.at(-1), x.finish], [300, 366, day(3)]);
  // بلا موعد
  kk = W.newKhatma({ mode: 'free' }, 1, D); x = W.wirdFor(kk, D); assert.deepEqual([x.pages, x.next, x.finish, x.complete], [[], 1, null, false]);
  kk.read[1] = D; x = W.wirdFor(kk, D); assert.deepEqual([x.next, x.complete, W.petals(kk, D).days.length], [2, true, 30]);
  // المستمرة
  kk = { ...W.newKhatma(W.datesPlan(D, day(9)), 1, D), name: 'س', repeat: true, remind: { at: '16:00' } }; for (let p = 1; p <= 604; p++) kk.read[p] = day(8);
  let nx = W.nextKhatma(kk, day(8)); assert.deepEqual([nx.plan, nx.start, Object.keys(nx.read).length, nx.name, nx.repeat, W.wirdFor(nx, day(8)).early], [{ mode: 'days', days: 10 }, day(9), 0, 'س', true, true]);
  assert.equal(W.nextKhatma(kk, day(12)).start, day(12));
}
// المواقيت والتذكير. القيم المرجعية من مكتبة adhan
{
  const N = await import('../js/remind.js'), hm = (key, loc, zone) => Object.values(N.prayerTimes(key, loc, zone));
  const near = (a, b) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) <= 2, `${a} / ${b}`));
  near(hm('2026-12-29', { lat: 25.2, lng: 55.27 }, 'Asia/Dubai'), [101, 501, 679, 819, 901]);
  near(hm('2026-06-21', { lat: 30.04, lng: 31.24 }, 'Africa/Cairo'), [68, 598, 812, 1019, 1113]);
  near(hm('2026-03-10', { lat: 21.42, lng: 39.83 }, 'Asia/Riyadh'), [138, 571, 775, 928, 1018]);
  near(hm('2026-10-01', { lat: -33.87, lng: 151.21 }, 'Australia/Sydney'), [-351, 106, 317, 478, 557]);
  const c = N.prayerICS('asr', { lat: 25.2, lng: 55.27 }, 'Asia/Dubai', '2026-12-29', 7);
  assert.equal(c.match(/BEGIN:VEVENT/g).length, 7); assert.ok(c.includes('UID:wird-2027-01-04@mushaf'));
  assert.equal(N.prayerICS('fajr', { lat: 30, lng: 31 }, 'Africa/Cairo', D, null).match(/BEGIN:VEVENT/g).length, 90);
  assert.ok(N.dailyICS('16:00', D, 30).includes('DTSTART:20260301T160000') && N.dailyICS('16:00', D, 30).includes('COUNT=30'));
}

// معاني الكلمات: كل كلمة مذكورة في آيتها، والآيات بلا معانٍ قيمتها 0
const G = json('data/words.json');
assert.equal(G.length, 6236); assert.equal(G.filter(Boolean).length, 5072);
assert.ok(G.every(l => l === 0 || l.every(([w, m]) => typeof w === 'string' && m.length > 1)));

// صفحات المصحف المرسومة: كل آية تبدأ مرة واحدة وفي صفحتها، وكل سطر فيه رسم، وكل شكل مشترك موجود
{
  const { gunzipSync } = await import('node:zlib'), open = n => gunzipSync(fs.readFileSync(new URL(`../data/mushaf/${n}.bin`, import.meta.url))).toString();
  const shapes = open('shapes').split('\n'), starts = [], titles = [];
  for (let p = 1; p <= 604; p++) {
    const [meta, ...rows] = open(p).split('\n'), lines = JSON.parse(meta), seen = new Set();
    assert.equal(lines.length, p < 3 ? 8 : 15); assert.equal(rows.length, lines.length);
    rows.forEach((r) => { assert.ok(r.split('|')[0].length > 50); for (const [, i] of r.matchAll(/#(\d+)/g)) assert.ok(shapes[i]); });
    for (const l of lines) if (l[0] === -1) titles.push(l[1]); else if (l[0] !== -2) {
      let x = Infinity;
      for (const [a, start, left, right] of l) { assert.ok(left < right && right <= x); x = left; seen.add(a); if (start) { starts.push(a); assert.equal(K.pageOf(a), p); } }
    }
    assert.deepEqual([Math.min(...seen), Math.max(...seen)], [K.firstAyahOn(p), K.lastAyahOn(p)]);
  }
  assert.deepEqual(starts, Array.from({ length: 6236 }, (_, i) => i)); assert.deepEqual(titles, Array.from({ length: 114 }, (_, i) => i));
}

// الصفحات المتخطاة داخل الورد
{ const { skipped } = await import('../js/wird.js'); assert.deepEqual(skipped([5, 6, 9, 10, 12]), [[7, 8], [11, 11]]); assert.deepEqual(skipped([5]), []); }

// البحث
const first = q => { const h = K.search(q).hits[0]; return h && `${K.surahOf(h.ayah) + 1}:${K.numberOf(h.ayah)}`; };
assert.equal(first('يا أيها الذين آمنوا كتب عليكم الصيام'), '2:183');
assert.equal(first('ياايها الناس اعبدوا'), '2:21');
assert.equal(first('الله لا إله إلا هو الحي القيوم لا تأخذه'), '2:255');
assert.equal(first('ها أنتم هؤلاء حاججتم'), '3:66');
assert.equal(first('مالي لا أرى الهدهد'), '27:20');
assert.equal(K.search('٢:٢٥٥').jump.ayah, 261); assert.equal(K.search('البقرة 255').jump.ayah, 261);
assert.equal(K.search('٣٠٠').jump.page, 300); assert.deepEqual(K.search('الكهف').surahs, [17]);
assert.equal(K.search('xyz').hits.length, 0);
console.log('كل الاختبارات ناجحة');
