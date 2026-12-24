// حفظ حالة القارئ على الجهاز
import { dayKey, wirdFor, newKhatma } from './wird.js';

const KEY = 'mushaf.v1';
const defaults = () => ({
  v: 1,
  settings: { theme: 'auto', view: 'mushaf', pages: 'auto', big: 32, tafsir: 19, count: 'turn', awake: true, reminder: '20:00' },
  pos: null,        // آخر صفحة عُرضت: { page }
  stop: null,       // آخر موضع وضعه القارئ: { kind: 'stop' | 'mark', p, a, passed }
  marks: [],        // آيات: [{ a, t }]
  pageMarks: [],    // صفحات: [{ p, t }]
  khatma: null,
  log: {},          // { '2026-01-31': { r: [صفحات], d: 1 } }
  finished: [],     // [{ start, end }]
});

export let S = read();
let failed = false;
const listeners = new Set();

function merge(raw) {
  const d = defaults();
  const out = { ...d, ...raw, settings: { ...d.settings, ...raw?.settings } };
  delete out.settings.dwell; delete out.settings.dwellSet; // إعدادات إصدارات سابقة
  if (raw && raw.stop === undefined) { // موضع محفوظ من إصدار سابق
    if (raw.pos?.ayah != null) out.stop = { kind: 'stop', p: raw.pos.page, a: raw.pos.ayah };
    else if (raw.pageMarks?.[0]) out.stop = { kind: 'mark', p: raw.pageMarks[0].p, a: null };
  }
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

export function startKhatma(plan, startPage) { S.khatma = newKhatma(plan, startPage, today()); save(); }
export function changePlan(plan) {
  // تغيير الخطة لا يمس الصفحات المقروءة، ويبدأ عدّ الأيام من اليوم
  S.khatma.plan = plan; S.khatma.start = today();
  let first = 1; while (first < 604 && S.khatma.read[first]) first++;
  S.khatma.startPage = first; syncDone(); save();
}
export function closeKhatma() {
  S.finished.push({ start: S.khatma.first ?? S.khatma.start, end: today() });
  S.khatma = null; save();
}

export const isRead = p => Boolean(S.khatma?.read[p] !== undefined || S.log[today()]?.r.includes(p));
export const isReadToday = p => Boolean(S.log[today()]?.r.includes(p));

function syncDone() {
  const t = today(), w = wird();
  if (!S.log[t]) return;
  if (w?.complete) S.log[t].d = 1; else delete S.log[t].d;
}
// يعيد true إن اكتمل ورد اليوم بهذه القراءة
export function markRead(pages) {
  const t = today(), was = S.log[t]?.d;
  S.log[t] ??= { r: [] };
  for (const p of pages) {
    if (!S.log[t].r.includes(p)) S.log[t].r.push(p);
    if (S.khatma && S.khatma.read[p] === undefined) S.khatma.read[p] = t;
  }
  if (S.stop && pages.includes(S.stop.p)) S.stop.passed = true;
  syncDone(); save();
  return !was && Boolean(S.log[t].d);
}
export function unmarkRead(pages) {
  const t = today();
  for (const p of pages) {
    if (S.log[t]) S.log[t].r = S.log[t].r.filter(x => x !== p);
    if (S.khatma) delete S.khatma.read[p];
  }
  syncDone(); save();
}

export function setPos(page) {
  if (S.pos?.page === page) return;
  S.pos = { page }; save();
}
export const isStop = a => S.stop?.kind === 'stop' && S.stop.a === a;
export function setStop(stop) { S.stop = stop; save(); }
export const isMarked = a => S.marks.some(m => m.a === a);
export function toggleMark(a) {
  S.marks = isMarked(a) ? S.marks.filter(m => m.a !== a) : [{ a, t: Date.now() }, ...S.marks];
  save(); return isMarked(a);
}
export const isPageMarked = p => S.pageMarks.some(m => m.p === p);
export function togglePageMark(p, a) {
  S.pageMarks = isPageMarked(p) ? S.pageMarks.filter(m => m.p !== p) : [{ p, t: Date.now() }, ...S.pageMarks];
  // العلامة الجديدة هي موضع المتابعة، وإزالتها تزيله
  if (isPageMarked(p)) S.stop = { kind: 'mark', p, a };
  else if (S.stop?.kind === 'mark' && S.stop.p === p) S.stop = null;
  save(); return isPageMarked(p);
}
export function set(name, value) { S.settings[name] = value; save(); }

export const exportJSON = () => JSON.stringify({ app: 'mushaf', ...S }, null, 1);
export function importJSON(text) {
  const raw = JSON.parse(text);
  if (raw?.app !== 'mushaf' || raw.v !== 1 || !Array.isArray(raw.marks) || typeof raw.log !== 'object') throw new Error('format');
  delete raw.app; S = merge(raw); save();
}
