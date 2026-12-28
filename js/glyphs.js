// رسم الصفحات كالمصحف المطبوع: خط لكل صفحة، فيه رسمة لكل كلمة بمدّها ومسافاتها.
// الخطوط لمجمع الملك فهد، وتُحمَّل من مؤسسة القرآن وقت القراءة ولا تُنشر مع التطبيق.
// لا يُستعمل ملف إلا إن طابقت بصمته ما رُوجع عليه، وإلا تبقى الصفحة بالخط المحفوظ مع التطبيق.
const URL_ = p => `https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p${p}.woff2`;
const FIRST = 0xfc41, KEEP = 12, PATIENCE = 2500;
export const LINE = 15.56; // عرض السطر المطبوع بوحدة em
let D = null, onReady = () => {};
const fonts = new Map(), wanted = new Map(), failed = new Map(); // الجاهز، وما طُلب ولم يصل: متى طُلب، وما تعذّر: عدد المحاولات

export async function init(notify) {
  onReady = notify;
  try { const r = await fetch('data/pages.json'); if (r.ok) D = await r.json(); } catch { /* يبقى الخط المحفوظ */ }
}
export const ready = p => !!D && fonts.has(p);
// طُلبت للتو: يحسن انتظارها لحظة بدل أن تظهر الصفحة بخط ثم تتبدل
export const coming = p => wanted.has(p) && performance.now() - wanted.get(p) < PATIENCE;
export const titleMoved = p => !!D && D.moved.includes(p);
export const family = p => `mushaf-p${p}`;

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
// الصفحات المطلوبة بترتيب أهميتها. ثلاثة ملفات في الوقت الواحد، فلا تنافس الصفحة المفتوحة ما بعدها على اتصال ضعيف
let queue = [], busy = 0;
export function want(list) {
  if (!D) return;
  queue = [...new Set(list)].filter(p => p >= 1 && p <= 604 && !fonts.has(p) && !changed.has(p));
  const now = performance.now();
  for (const p of queue) if (!wanted.has(p)) { wanted.set(p, now); setTimeout(() => { if (!fonts.has(p)) onReady(p); }, PATIENCE + 20); }
  for (const p of wanted.keys()) if (!queue.includes(p) && !loading.has(p)) wanted.delete(p);
  pump();
}
const loading = new Set(), changed = new Set(); // changed: ملفها عند المصدر ليس الذي رُوجع عليه، فلا يُطلب ثانية
export const refused = p => changed.has(p);
function pump() {
  while (busy < 3) {
    const p = queue.find(x => !loading.has(x));
    if (p === undefined) return;
    queue = queue.filter(x => x !== p); loading.add(p); busy++;
    load(p).then(() => { failed.delete(p); }, () => { failed.set(p, (failed.get(p) ?? 0) + 1); }).then(() => { busy--; loading.delete(p); wanted.delete(p); onReady(p); pump(); });
  }
}
async function load(p) {
  const get = async (cache) => {
    const res = await fetch(URL_(p), { credentials: 'omit', referrerPolicy: 'no-referrer', cache, signal: AbortSignal.timeout?.(20000) });
    if (!res.ok) throw new Error(res.status);
    const data = await res.arrayBuffer();
    return hex(await crypto.subtle.digest('SHA-256', data)).startsWith(D.sha[p - 1]) ? data : null;
  };
  // نسخة ناقصة أو تالفة في ذاكرة المتصفح تُستبدل من الشبكة
  const data = await get('default') ?? await get('reload');
  if (!data) { changed.add(p); throw new Error('changed'); }
  const face = await new FontFace(family(p), data).load();
  document.fonts.add(face); fonts.set(p, face);
}
// ما بعُد عن الصفحة المفتوحة يُحذف من الذاكرة ويبقى في ذاكرة المتصفح. والأولى تبقى: منها رسم البسملة
export function trim(center) {
  for (const [p, f] of fonts) if (p !== 1 && Math.abs(p - center) > KEEP) { document.fonts.delete(f); fonts.delete(p); }
}
// مهلة قبل إعادة ما تعذّر، تطول مع كل محاولة
export const pause = pages => Math.min(30000, 1500 * 2 ** (Math.max(1, ...pages.map(p => failed.get(p) ?? 1)) - 1));

// سطور الصفحة: كل سطر أجزاء حسب الآيات { a, start, text, no } وعرضه الطبيعي
export function rows(p, Q, ayahOf) {
  const from = Q.pages[p - 1], to = Q.pages[p] ?? Q.words.length, toks = [];
  let code = FIRST;
  for (let w = from; w < to; w++) {
    const a = ayahOf(w), n = D.marks[w] ?? 1;
    for (let j = 0; j < n; j++) toks.push([a, w, j, String.fromCharCode(code++)]);
    if (w === (Q.ayahs[a + 1] ?? Q.words.length) - 1) toks.push([a, w, -1, String.fromCharCode(code++)]);
  }
  return D.lines[p - 1].map((s, i, all) => {
    const parts = [];
    for (const [a, w, j, ch] of toks.slice(s, all[i + 1] ?? toks.length)) {
      let part = parts.at(-1);
      if (!part || part.a !== a) parts.push(part = { a, start: false, text: '', no: '' });
      if (w === Q.ayahs[a] && j === 0) part.start = true;
      if (j < 0) part.no = ch; else part.text += ch;
    }
    return { word: toks[s][1], fresh: toks[s][2] === 0, parts, width: D.widths[p - 1][i] / 100 };
  });
}
export const basmala = () => String.fromCharCode(FIRST, FIRST + 1, FIRST + 2, FIRST + 3);
