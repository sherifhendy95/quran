// حفظ حالة القارئ على الجهاز
import { dayKey, wirdFor, newKhatma, nextKhatma } from './wird.js';

const KEY = 'mushaf.v1';
const defaults = () => ({
  v: 1,
  settings: { theme: 'auto', view: 'mushaf', pages: 'auto', pagesV: 1, big: 32, tafsir: 19, count: 'turn', turn: 'slide', bar: 'auto', look: 'gold', tab: 'tafsir', awake: true, reminder: '20:00' },
  pos: null,        // آخر صفحة عُرضت: { page }
  stop: null,       // آخر موضع وضعه القارئ: { kind: 'stop' | 'mark', p, a, passed }
  marks: [],        // آيات: [{ a, t }]
  pageMarks: [],    // صفحات: [{ p, t }]
  khatma: null,
  log: {},          // { '2026-01-31': { r: [صفحات], d: 1 } }
  finished: [],     // [{ start, end }]
  // أوقات آخر تغيير، للدمج بين الأجهزة
  kt: 0, stopT: 0, posT: 0, gone: {},
});

export let S = read();
let failed = false;
const listeners = new Set();

function merge(raw) {
  const d = defaults();
  const out = { ...d, ...raw, settings: { ...d.settings, ...raw?.settings } };
  delete out.settings.dwell; delete out.settings.dwellSet; delete out.settings.hint; delete out.settings.tools; // إعدادات إصدارات سابقة
  if (out.settings.turn === 'paper') out.settings.turn = 'slide';
  // زر الصفحتين في الإصدارات السابقة كان يثبّت العرض على كل الاتجاهات. يعود مرة واحدة إلى «حسب الجهاز»
  if (raw?.settings?.pages === 'two' && !raw.settings.pagesV) out.settings.pages = 'auto';
  if (raw && raw.stop === undefined) { // موضع محفوظ من إصدار سابق
    if (raw.pos?.ayah != null) out.stop = { kind: 'stop', p: raw.pos.page, a: raw.pos.ayah };
    else if (raw.pageMarks?.[0]) out.stop = { kind: 'mark', p: raw.pageMarks[0].p, a: null };
  }
  if (raw?.khatma && !raw.kt) out.kt = Date.parse(raw.khatma.start) || 1;
  return out;
}
function read() {
  try { return merge(JSON.parse(localStorage.getItem(KEY)) ?? {}); } catch { return defaults(); }
}
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); failed = false; } catch { failed = true; }
  for (const f of listeners) f(S);
}
export const saveFailed = () => failed;
export const onChange = f => listeners.add(f);
addEventListener('storage', (e) => { if (e.key === KEY) { S = read(); for (const f of listeners) f(S); } });

export const today = () => dayKey();
export const wird = () => (S.khatma ? wirdFor(S.khatma, today()) : null);

// extra: { name, remind, repeat }
export function startKhatma(plan, startPage, extra = {}) { S.khatma = { ...newKhatma(plan, startPage, today()), ...extra }; S.kt = Date.now(); save(); }
export function describeKhatma(extra) { Object.assign(S.khatma, extra); S.khatma.planT = Date.now(); save(); }
// ختمة مستمرة اكتملت: تُسجل وتبدأ التالية بالخطة نفسها
export function renewKhatma(name) {
  const k = S.khatma; if (!k?.repeat || !wird().khatmaDone) return false;
  closeKhatma(); S.khatma = { ...nextKhatma(k, today()), ...(name ? { name } : {}) }; S.kt = Date.now(); save(); return true;
}
export function cancelKhatma() { S.khatma = null; S.kt = Date.now(); save(); }
// القارئ يحدد أين وصل: ما قبل الصفحة مقروء، وما كان مقروءًا بعدها متصلًا بها يعود غير مقروء
function moveTo(k, page) {
  const now = Date.now(), old = reached(k); k.ch ??= {};
  for (let p = 1; p <= Math.max(page, old); p++) {
    if (p <= page ? k.read[p] !== undefined : k.read[p] === undefined) continue;
    if (p <= page) k.read[p] = '0'; else delete k.read[p];
    k.ch[p] = now;
  }
}
export function reached(k = S.khatma) { let p = 0; while (k.read[p + 1] !== undefined) p++; return p; }
export function setReached(page) { moveTo(S.khatma, page); syncDone(); save(); }
const samePlan = (a, b) => a.mode === b.mode && a.days === b.days && a.pages === b.pages && !a.cut === !b.cut && a.from === b.from && a.to === b.to;
// حفظ الخطة نفسها لا يعيد عدّ أيامها من اليوم
export const planChanged = plan => !samePlan(plan, S.khatma.plan);
// الورد الذي ستعطيه الخطة لو حُفظت، بحساب الصفحة الرئيسية نفسه
export function preview(plan, page) {
  if (!S.khatma) return wirdFor(newKhatma(plan, page, today()), today());
  const k = structuredClone(S.khatma);
  if (page !== reached(k)) moveTo(k, page);
  if (planChanged(plan)) { k.plan = plan; k.start = plan.from ?? today(); k.startPage = Math.min(604, reached(k) + 1); }
  return wirdFor(k, today());
}
export function changePlan(plan) {
  // تغيير الخطة لا يمس الصفحات المقروءة، ويبدأ عدّ الأيام من اليوم أو من تاريخ البداية المختار
  delete S.khatma.again; S.khatma.plan = plan; S.khatma.start = plan.from ?? today(); S.khatma.planT = Date.now();
  let first = 1; while (first < 604 && S.khatma.read[first]) first++;
  S.khatma.startPage = first; syncDone(); save();
}
export function closeKhatma() {
  const t = today(), start = S.khatma.first ?? S.khatma.start;
  S.finished.push({ start: start < t ? start : t, end: t });
  cancelKhatma();
}

export const isRead = p => Boolean(S.khatma?.read[p] !== undefined || S.log[today()]?.r.includes(p));
export const isReadToday = p => Boolean(S.log[today()]?.r.includes(p));

function syncDone() {
  const t = today(), w = wird();
  if (!S.log[t]) return;
  if (w?.complete) S.log[t].d = 1; else if (!w?.early) delete S.log[t].d; // من أتم ختمته اليوم وبدأت التالية من الغد فقد أتم ورده
}
// يعيد true إن اكتمل ورد اليوم بهذه القراءة
export function markRead(pages) {
  const t = today(), was = S.log[t]?.d;
  const now = Date.now(), day = S.log[t] ??= { r: [] };
  for (const p of pages) {
    if (!day.r.includes(p)) { day.r.push(p); (day.c ??= {})[p] = now; }
    if (S.khatma && S.khatma.read[p] === undefined) { S.khatma.read[p] = t; (S.khatma.ch ??= {})[p] = now; }
  }
  if (S.stop && pages.includes(S.stop.p)) S.stop.passed = true;
  syncDone(); save();
  return !was && Boolean(S.log[t].d) && S.khatma?.plan.mode !== 'free';
}
export function unmarkRead(pages) {
  const t = today(), now = Date.now(), day = S.log[t];
  for (const p of pages) {
    if (day) { day.r = day.r.filter(x => x !== p); (day.c ??= {})[p] = now; }
    if (S.khatma) { delete S.khatma.read[p]; (S.khatma.ch ??= {})[p] = now; }
  }
  syncDone(); save();
}

export function setPos(page) {
  if (S.pos?.page === page) return;
  S.pos = { page }; S.posT = Date.now(); save();
}
export const isStop = a => S.stop?.kind === 'stop' && S.stop.a === a;
export function setStop(stop) { S.stop = stop; S.stopT = Date.now(); save(); }
export const isMarked = a => S.marks.some(m => m.a === a);
export function toggleMark(a) {
  if (isMarked(a)) S.gone[`a${a}`] = Date.now();
  S.marks = isMarked(a) ? S.marks.filter(m => m.a !== a) : [{ a, t: Date.now() }, ...S.marks];
  save(); return isMarked(a);
}
export const isPageMarked = p => S.pageMarks.some(m => m.p === p);
export function togglePageMark(p, a) {
  if (isPageMarked(p)) S.gone[`p${p}`] = Date.now();
  S.pageMarks = isPageMarked(p) ? S.pageMarks.filter(m => m.p !== p) : [{ p, t: Date.now() }, ...S.pageMarks];
  // «توقفت هنا» لا يغيّره إلا القارئ. ومن لم يضعه فموضع متابعته أحدث علامة صفحة، وإن أُزيلت فالتي قبلها
  if (S.stop?.kind !== 'stop') {
    const last = S.pageMarks.reduce((x, m) => (x && x.t >= m.t ? x : m), null);
    if (isPageMarked(p)) { S.stop = { kind: 'mark', p, a }; S.stopT = Date.now(); }
    else if (S.stop?.p === p) { S.stop = last && { kind: 'mark', p: last.p, a: null, ...(isRead(last.p) ? { passed: true } : {}) }; S.stopT = Date.now(); }
  }
  save(); return isPageMarked(p);
}
// الإصدارات السابقة تركت صفحات ختمة الجهاز عند أول ربط. تُستعاد مرة واحدة من النسخة التي حُفظت قبله
export function recoverBeforeLink(adopt) {
  try {
    if (localStorage.getItem('mushaf.recovered')) return 0;
    const old = JSON.parse(localStorage.getItem('mushaf.before-link'));
    localStorage.setItem('mushaf.recovered', '1');
    // ختمة بدأت بعد الربط لا يُضاف إليها شيء
    if (!old?.khatma || !S.khatma || S.kt > Math.max(old.posT ?? 0, old.kt ?? 0)) return 0;
    const before = Object.keys(S.khatma.read).length;
    S.khatma = adopt(old.khatma, S.khatma);
    const n = Object.keys(S.khatma.read).length - before;
    if (n > 0) { syncDone(); save(); }
    return Math.max(0, n);
  } catch { return 0; }
}
// حالة قادمة من المزامنة؛ الإعدادات تبقى خاصة بكل جهاز
export function applyState(state) { S = merge({ ...state, settings: S.settings }); syncDone(); save(); }
export function set(name, value) { S.settings[name] = value; save(); }

export const exportJSON = () => JSON.stringify({ app: 'mushaf', ...S }, null, 1);
export function importJSON(text) {
  const raw = JSON.parse(text);
  if (raw?.app !== 'mushaf' || raw.v !== 1 || !Array.isArray(raw.marks) || typeof raw.log !== 'object') throw new Error('format');
  delete raw.app; S = merge(raw);
  S.kt = S.stopT = Date.now(); // الاستعادة اختيار صريح، فتغلب ما على الأجهزة الأخرى
  save();
}
