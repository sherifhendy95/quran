// بيانات المصحف: النص والصفحات والأجزاء والبحث
export const TOTAL_PAGES = 604;
export const PAGE_EM = 16.2; // عرض سطر المصحف بوحدة em
export const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
export const latin = s => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

export let Q = null;
let words, tafsirPromise;

// آخر عنصر في قائمة تصاعدية لا يزيد عن القيمة
export function floorIndex(list, value) {
  let lo = 0, hi = list.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (list[mid] <= value) lo = mid; else hi = mid - 1; }
  return lo;
}

export function init(raw) {
  Q = raw;
  words = raw.words.split('|');
  Q.words = words;
  Q.plain = raw.plain.split('|');
  Q.surahFirst = raw.surahs.map(s => s.first);
  Q.sajdaSet = new Set(raw.sajdas);
  return Q;
}

export async function load() {
  const res = await fetch('data/quran.json');
  if (!res.ok) throw new Error(`quran.json ${res.status}`);
  return init(await res.json());
}

export const wordEnd = a => Q.ayahs[a + 1] ?? words.length;
export const surahOf = a => floorIndex(Q.surahFirst, a);
export const numberOf = a => a - Q.surahFirst[surahOf(a)] + 1;
export const pageOf = a => floorIndex(Q.pages, Q.ayahs[a]) + 1;
export const firstAyahOn = p => floorIndex(Q.ayahs, Q.pages[p - 1]);
export const juzOfPage = p => floorIndex(Q.juz, Q.pages[p - 1]) + 1;
export const juzStartAyah = j => floorIndex(Q.ayahs, Q.juz[j - 1]);
export const juzStartPage = j => floorIndex(Q.pages, Q.juz[j - 1]) + 1;
export const ayahText = a => words.slice(Q.ayahs[a], wordEnd(a)).join(' ');
export const ayahRef = a => `سورة ${Q.surahs[surahOf(a)].name}، الآية ${ar(numberOf(a))}`;
export const basmala = () => words.slice(0, 4).join(' ');

// السور التي تظهر في الصفحة، والسورة المعروضة في العنوان هي أول ما يبدأ فيها أو المستمرة
export function surahsOn(p) {
  const last = floorIndex(Q.ayahs, (Q.pages[p] ?? words.length) - 1);
  const out = [];
  for (let s = surahOf(firstAyahOn(p)); s <= surahOf(last); s++) out.push(s);
  return out;
}

export function quarterLabel(p) {
  const last = floorIndex(Q.ayahs, (Q.pages[p] ?? words.length) - 1);
  const i = floorIndex(Q.quarters, last);
  const hizb = Math.floor(i / 4) + 1;
  return `${['', 'ربع ', 'نصف ', 'ثلاثة أرباع '][i % 4]}الحزب ${ar(hizb)}`;
}

export const hizbStart = h => Q.quarters[(h - 1) * 4];
export const hizbOfPage = p => floorIndex(Q.quarters, floorIndex(Q.ayahs, (Q.pages[p] ?? words.length) - 1)) / 4 + 1 | 0;

export const hizbOfAyah = a => (floorIndex(Q.quarters, a) >> 2) + 1;
// أول آية تبدأ في الصفحة، أو الآية الممتدة فيها إن لم تبدأ فيها آية
export function ayahOnPage(p) {
  const a = firstAyahOn(p);
  return Q.ayahs[a] < Q.pages[p - 1] && a < 6235 && pageOf(a + 1) === p ? a + 1 : a;
}

export const lastAyahOn = p => floorIndex(Q.ayahs, (Q.pages[p] ?? words.length) - 1);

// ربع يبدأ في هذه الصفحة، كما يُكتب في هامش المصحف
export function quarterOn(p) {
  const from = Q.pages[p - 1], to = Q.pages[p] ?? words.length, i = Q.quarters.findIndex(a => Q.ayahs[a] >= from && Q.ayahs[a] < to);
  return i < 0 ? null : `${['', 'ربع ', 'نصف ', 'ثلاثة أرباع '][i % 4]}الحزب ${ar((i >> 2) + 1)}`;
}

let wordsPromise;
export function loadWords() {
  wordsPromise ??= fetch('data/words.json').then((r) => {
    if (!r.ok) throw new Error(`words.json ${r.status}`);
    return r.json();
  }).catch((e) => { wordsPromise = null; throw e; });
  return wordsPromise;
}

export function loadTafsir() {
  tafsirPromise ??= fetch('data/tafsir.json').then((r) => {
    if (!r.ok) throw new Error(`tafsir.json ${r.status}`);
    return r.json();
  }).catch((e) => { tafsirPromise = null; throw e; });
  return tafsirPromise;
}

/* ---------- البحث ---------- */
export const fold = s => s.normalize('NFKC').replace(/[\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  .replace(/[^\u0621-\u064a0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

let index;
function buildIndex() {
  // نص واحد بلا مسافات، مع بداية كل كلمة فيه، حتى تُطابق «يا أيها» كلمة «ياأيها»
  const starts = new Array(Q.plain.length), parts = [];
  let n = 0;
  Q.plain.forEach((w, i) => { const f = fold(w).replace(/ /g, ''); starts[i] = n; n += f.length; parts.push(f); });
  index = { text: parts.join(''), starts };
}

export function search(input, limit = 300) {
  const q = fold(latin(input));
  if (!q) return { jump: null, surahs: [], hits: [], total: 0 };
  const surahKey = s => fold(s).replace(/^ال/, '').replace(/ /g, '');
  let jump = null;
  const nums = latin(input).trim().match(/^(\d{1,3})(?:\s*[:/،, ]\s*(\d{1,3}))?$/);
  if (nums) {
    const [, x, y] = nums.map(v => v && +v);
    if (y && x >= 1 && x <= 114 && y >= 1 && y <= Q.surahs[x - 1].count) jump = { ayah: Q.surahFirst[x - 1] + y - 1 };
    else if (!y && x >= 1 && x <= TOTAL_PAGES) jump = { page: x };
    return { jump, surahs: !y && x >= 1 && x <= 114 ? [x - 1] : [], hits: [], total: 0 };
  }
  const named = q.match(/^(?:سوره )?(.+?) (?:الايه |ايه )?(\d{1,3})$/);
  if (named) {
    const s = Q.surahs.findIndex(x => surahKey(x.name) === surahKey(named[1]));
    if (s >= 0 && +named[2] >= 1 && +named[2] <= Q.surahs[s].count) jump = { ayah: Q.surahFirst[s] + +named[2] - 1 };
  }
  const key = surahKey(q.replace(/^سوره /, ''));
  const surahs = key ? Q.surahs.map((s, i) => i).filter(i => surahKey(Q.surahs[i].name).startsWith(key)) : [];

  if (!index) buildIndex();
  const needle = q.replace(/ /g, ''), spaced = q.includes(' ');
  const hits = [], seen = new Map();
  let total = 0;
  if (needle.length >= 2) {
    for (let at = index.text.indexOf(needle); at >= 0; at = index.text.indexOf(needle, at + 1)) {
      const w1 = floorIndex(index.starts, at), w2 = floorIndex(index.starts, at + needle.length - 1);
      if (!spaced && w1 !== w2) continue;              // كلمة واحدة لا تمتد على كلمتين
      if (spaced && index.starts[w1] !== at && at - index.starts[w1] > 3) continue; // عبارة تبدأ من أول الكلمة أو بعد حرف عطف وتعريف
      const a = floorIndex(Q.ayahs, w1);
      if (w2 >= wordEnd(a)) continue;
      if (!seen.has(a)) { total++; if (hits.length < limit) { const h = { ayah: a, words: new Set() }; seen.set(a, h); hits.push(h); } else seen.set(a, null); }
      const h = seen.get(a);
      if (h) for (let w = w1; w <= w2; w++) h.words.add(w);
    }
  }
  return { jump, surahs, hits, total };
}
