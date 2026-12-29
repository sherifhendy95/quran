// دمج حالتين من جهازين. دوال خالصة: النتيجة نفسها أيًا كان ترتيب الدمج، مختبرة في tools/test-sync.mjs
const str = x => JSON.stringify(x ?? null);
// الأحدث يفوز، وعند التساوي اختيار ثابت لا يتوقف على الترتيب
const later = (a, ta = 0, b, tb = 0) => (ta !== tb ? (ta > tb ? a : b) : str(a) >= str(b) ? a : b);
const sorted = o => Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));

function mergeKhatma(a, b) {
  const ch = {}, read = {};
  for (const p of new Set([...Object.keys(a.read), ...Object.keys(b.read), ...Object.keys(a.ch ?? {}), ...Object.keys(b.ch ?? {})])) {
    const ta = a.ch?.[p] ?? 0, tb = b.ch?.[p] ?? 0;
    let v;
    if (ta !== tb) v = ta > tb ? a.read[p] : b.read[p];
    else if (a.read[p] === undefined || b.read[p] === undefined) v = a.read[p] ?? b.read[p];
    else v = a.read[p] < b.read[p] ? a.read[p] : b.read[p];
    if (v !== undefined) read[p] = v;
    if (ta || tb) ch[p] = Math.max(ta, tb);
  }
  const plan = k => ({ plan: k.plan, start: k.start, startPage: k.startPage, ...Object.fromEntries(['name', 'remind', 'repeat', 'again'].filter(x => k[x] !== undefined).map(x => [x, k[x]])), planT: k.planT ?? 0 });
  return { ...later(plan(a), a.planT, plan(b), b.planT), read: sorted(read), ch: sorted(ch) };
}

function mergeDay(a = { r: [] }, b = { r: [] }) {
  const c = {}, r = [];
  for (const p of new Set([...a.r, ...b.r, ...Object.keys({ ...a.c, ...b.c }).map(Number)])) {
    const ta = a.c?.[p] ?? 0, tb = b.c?.[p] ?? 0, ina = a.r.includes(p), inb = b.r.includes(p);
    if (ta === tb ? ina || inb : ta > tb ? ina : inb) r.push(p);
    if (ta || tb) c[p] = Math.max(ta, tb);
  }
  return { r: r.sort((x, y) => x - y), c: sorted(c), ...(a.d || b.d ? { d: 1 } : {}) };
}

function mergeMarks(a, b, key, prefix, gone) {
  const by = new Map();
  for (const m of [...a, ...b]) if (!(by.get(m[key])?.t >= m.t)) by.set(m[key], m);
  return [...by.values()].filter(m => !((gone[prefix + m[key]] ?? 0) >= m.t)).sort((x, y) => y.t - x.t || x[key] - y[key]);
}

// صفحات ختمتين معًا، بخطة الثانية وبدايتها
export const adoptKhatma = (from, into) => ({ ...into, planT: into.planT ?? 0, ...(({ read, ch }) => ({ read, ch }))(mergeKhatma(from, into)) });

// first: أول ربط لهذا الجهاز. خطة الملف هي المعتمدة، وتُضاف إليها الصفحات المقروءة على الجهاز
export function mergeState(local, remote, first = false) {
  const a = local, b = remote, gone = {};
  for (const k of new Set([...Object.keys(a.gone ?? {}), ...Object.keys(b.gone ?? {})])) gone[k] = Math.max(a.gone?.[k] ?? 0, b.gone?.[k] ?? 0);
  const out = { v: 1, gone: sorted(gone) };
  out.kt = Math.max(a.kt ?? 0, b.kt ?? 0);
  if (first && b.khatma) { out.khatma = a.khatma ? adoptKhatma(a.khatma, b.khatma) : b.khatma; out.kt = b.kt ?? 0; }
  else if (first && a.khatma) { out.khatma = a.khatma; out.kt = Math.max(a.kt ?? 0, (b.kt ?? 0) + 1); }
  else if ((a.kt ?? 0) === (b.kt ?? 0) && a.khatma && b.khatma) out.khatma = mergeKhatma(a.khatma, b.khatma);
  else out.khatma = later(a.khatma, a.kt, b.khatma, b.kt) ?? null;
  out.stop = later(a.stop, a.stopT, b.stop, b.stopT) ?? null; out.stopT = Math.max(a.stopT ?? 0, b.stopT ?? 0);
  if (out.stop && (a.stopT ?? 0) === (b.stopT ?? 0) && (a.stop?.passed || b.stop?.passed)) out.stop = { ...out.stop, passed: true };
  out.pos = later(a.pos, a.posT, b.pos, b.posT) ?? null; out.posT = Math.max(a.posT ?? 0, b.posT ?? 0);
  out.marks = mergeMarks(a.marks, b.marks, 'a', 'a', gone);
  out.pageMarks = mergeMarks(a.pageMarks, b.pageMarks, 'p', 'p', gone);
  out.log = sorted(Object.fromEntries([...new Set([...Object.keys(a.log), ...Object.keys(b.log)])].map(k => [k, mergeDay(a.log[k], b.log[k])])));
  out.finished = [...new Map([...a.finished, ...b.finished].map(f => [`${f.start}|${f.end}`, f])).values()].sort((x, y) => (str(x) < str(y) ? -1 : 1));
  return out;
}

// مقارنة لا تتأثر بترتيب الحقول
export const canon = x => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? sorted(v) : v));

export function parseLink(text) {
  const m = String(text).trim().match(/^(https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,}\/exec)\?k=([\w-]{20,})$/);
  return m && { url: m[1], key: m[2] };
}
