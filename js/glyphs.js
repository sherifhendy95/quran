// رسم الصفحات كالمصحف المطبوع: خط لكل صفحة، فيه رسمة لكل كلمة بمدّها ومسافاتها.
// الخطوط لمجمع الملك فهد، وتُحمَّل من مؤسسة القرآن وقت القراءة ولا تُنشر مع التطبيق.
// لا يُستعمل ملف إلا إن طابقت بصمته ما رُوجع عليه، وإلا تبقى الصفحة بالخط المحفوظ مع التطبيق.
const URL_ = p => `https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p${p}.woff2`;
const FIRST = 0xfc41, KEEP = 24, PATIENCE = 1500;
export const LINE = 15.56; // عرض السطر المطبوع بوحدة em
let D = null, onReady = () => {};
const fonts = new Map(), wanted = new Map(); // الجاهز، وما طُلب ولم يصل: متى طُلب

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
export async function want(p) {
  if (!D || p < 1 || p > 604) return;
  if (fonts.has(p)) { const f = fonts.get(p); fonts.delete(p); fonts.set(p, f); return; }
  if (wanted.has(p)) return;
  wanted.set(p, performance.now());
  setTimeout(() => { if (wanted.has(p)) onReady(p); }, PATIENCE + 20);
  try {
    const res = await fetch(URL_(p), { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(res.status);
    const data = await res.arrayBuffer();
    if (!hex(await crypto.subtle.digest('SHA-256', data)).startsWith(D.sha[p - 1])) throw new Error('changed');
    const face = await new FontFace(family(p), data).load();
    document.fonts.add(face); fonts.set(p, face);
    // الصفحة الأولى تبقى: منها رسم البسملة
    for (const [k, f] of fonts) { if (fonts.size <= KEEP) break; if (k !== 1 && Math.abs(k - p) > 6) { document.fonts.delete(f); fonts.delete(k); } }
  } catch { /* بلا اتصال: يُعاد الطلب عند العودة إلى الصفحة */ }
  wanted.delete(p); onReady(p);
}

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
