// صفحات مصحف المدينة المطبوع (طبعة ١٤٤١هـ) من مجمع الملك فهد: رسم متجهات، ملف لكل صفحة في data/mushaf.
// تنزل كلها إلى الجهاز وحدها في الخلفية، والصفحة المفتوحة قبل غيرها. وتبنيها tools/build-mushaf.py
const URL_ = p => `data/mushaf/${p}.bin`, STORE = 'pages-1441-1', KEEP = 12, PATIENCE = 2500, TOTAL = 604;
export const LEFT = 3, WIDE = 334; // حدود الحبر أفقيًا بوحدة الصفحة المطبوعة، وهي ٣٤٥ عرضًا
let shapes = null, onReady = () => {};
const pages = new Map(), wanted = new Map(), failed = new Map(), loading = new Set(); // الجاهز، وما طُلب ولم يصل: متى طُلب، وما تعذّر: عدد المحاولات

// الملفات مضغوطة، والضغط يحمل بصمة يفشل فكّه إن نقص الملف أو تلف
const unpack = data => new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
export async function init(notify) {
  onReady = notify;
  try { const r = await fetch('data/mushaf/shapes.bin'); if (r.ok) shapes = (await unpack(await r.arrayBuffer())).split('\n'); } catch { /* متصفح قديم: تبقى الصفحات بالخط المحفوظ */ }
}
export const ready = p => pages.has(p);
// طُلبت للتو: يحسن انتظارها لحظة بدل أن تظهر الصفحة بخط ثم تتبدل
export const coming = p => wanted.has(p) && performance.now() - wanted.get(p) < PATIENCE;

/* ---------- التحميل ---------- */
// الأقرب إلى الصفحة المفتوحة أولًا، ثم بقية المصحف للحفظ
let queue = [], rest = [], busy = 0, held = false, quiet = 0, lull;
export const hush = () => { quiet = performance.now() + 1500; };
export function want(list) {
  if (!shapes) return;
  queue = [...new Set(list)].filter(p => p >= 1 && p <= TOTAL && !pages.has(p));
  const now = performance.now();
  for (const p of queue) if (!wanted.has(p)) { wanted.set(p, now); setTimeout(() => { if (!pages.has(p)) onReady(p); }, PATIENCE + 20); }
  for (const p of wanted.keys()) if (!queue.includes(p) && !loading.has(p)) wanted.delete(p);
  pump();
}
function pump() {
  while (busy < 4) {
    const p = queue.find(x => !loading.has(x));
    if (p === undefined) break;
    queue = queue.filter(x => x !== p); loading.add(p); busy++;
    load(p).then(() => { failed.delete(p); }, () => { failed.set(p, (failed.get(p) ?? 0) + 1); }).then(() => { busy--; loading.delete(p); wanted.delete(p); onReady(p); pump(); });
  }
  // الحفظ في الخلفية يفسح الطريق للتقليب
  const wait = quiet - performance.now();
  if (wait > 0) { clearTimeout(lull); if (rest.length) lull = setTimeout(pump, wait + 20); return; }
  while (busy < 2 && !queue.length && !held && rest.length) {
    const p = rest.shift(); busy++;
    bytes(p).then(() => { tries = 0; }, () => { rest.unshift(p); hold(); }).then(() => { busy--; if (!rest.length) finish(); pump(); });
  }
}
const box = async () => { try { return 'caches' in self ? await caches.open(STORE) : null; } catch { return null; } };
async function bytes(p) {
  const c = await box(), kept = await c?.match(URL_(p));
  if (kept) { got(p); return kept.arrayBuffer(); }
  const res = await fetch(URL_(p), { signal: AbortSignal.timeout?.(20000) });
  if (!res.ok) throw new Error(res.status);
  const data = await res.arrayBuffer(); await unpack(data);
  if (c) { try { await c.put(URL_(p), new Response(data.slice(0))); got(p); } catch { full = held = true; onStep(); } }
  return data;
}
async function load(p) {
  let text;
  try { text = await unpack(await bytes(p)); } catch (e) { await (await box())?.delete(URL_(p)); have.delete(p); throw e; }
  const [meta, ...rows] = text.split('\n'), ink = s => s.replace(/#(\d+)/g, (_, i) => shapes[i]);
  pages.set(p, JSON.parse(meta).map((line, i) => { const [words, marks] = rows[i].split('|'); return { line, words: ink(words), marks: ink(marks) }; }));
}
// ما بعُد عن الصفحة المفتوحة يُحذف من الذاكرة ويبقى محفوظًا على الجهاز
export function trim(center) { for (const p of pages.keys()) if (Math.abs(p - center) > KEEP) pages.delete(p); }
// مهلة قبل إعادة ما تعذّر، تطول مع كل محاولة
export const pause = list => Math.min(30000, 1500 * 2 ** (Math.max(1, ...list.map(p => failed.get(p) ?? 1)) - 1));

/* ---------- حفظ المصحف كله وحده ---------- */
const have = new Set();
let tries = 0, full = false, saver = false, timer, onStep = () => {};
const got = (p) => { if (!have.has(p)) { have.add(p); onStep(); } };
export const watch = (f) => { onStep = f; };
export const status = () => ({ n: have.size, all: have.size >= TOTAL, full, off: !shapes, waiting: held, saver });
function hold() {
  if (held) return;
  held = true; clearTimeout(timer); onStep();
  timer = setTimeout(resume, Math.min(300000, 4000 * 2 ** tries++));
}
function resume() { if (held && !full) { held = false; onStep(); pump(); } }
function finish() { if (have.size >= TOTAL) navigator.storage?.persist?.().catch(() => {}); }
export async function keepAll() {
  if (!shapes) return;
  const c = await box(); if (!c) return;
  for (const r of await c.keys()) { const p = +r.url.match(/(\d+)\.bin$/)?.[1]; if (p) have.add(p); }
  onStep();
  // خطوط النسخة السابقة لم تعد مستعملة
  caches.delete('quran-fonts').catch(() => {});
  for (const k of await caches.keys()) if (k.startsWith('pages-') && k !== STORE) caches.delete(k);
  // من اختار توفير البيانات في متصفحه لا يُحمَّل له إلا ما يفتحه
  saver = !!navigator.connection?.saveData; if (saver) { onStep(); return; }
  rest = Array.from({ length: TOTAL }, (_, i) => i + 1).filter(p => !have.has(p));
  addEventListener('online', () => { tries = 0; resume(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
  pump();
}

/* ---------- الرسم ---------- */
// سطور الصفحة: { surah } عنوان، أو { basmala }، أو { parts } أجزاء السطر حسب الآيات، من اليمين
export const rows = p => pages.get(p).map(({ line, words, marks }) => {
  const art = `<svg class="ink" viewBox="${p < 3 ? '1150 -1 4600 2' : `${LEFT * 20} -1 ${WIDE * 20} 2`}" aria-hidden="true"><path d="${words}"/>${marks ? `<path class="no" d="${marks}"/>` : ''}</svg>`;
  if (line[0] === -1) return { surah: line[1], art };
  if (line[0] === -2) return { basmala: true, art };
  const from = p < 3 ? 57.5 : LEFT, wide = p < 3 ? 230 : WIDE, pc = x => Math.max(0, Math.min(100, (x - from) / wide * 100));
  return { art, parts: line.map(([a, start, l, r], i) => {
    const right = i || pc(r) < 96 ? pc(r) : 100, left = i < line.length - 1 || pc(l) > 4 ? pc(l) : 0;
    return { a, start: !!start, left: +left.toFixed(2), width: +(right - left).toFixed(2) };
  }) };
});
