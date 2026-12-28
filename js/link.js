// الربط التلقائي بملف Google Sheet يملكه القارئ (tools/sheet-link.gs)
import * as store from './store.js';
import { mergeState, adoptKhatma, parseLink, canon } from './sync.js';
import { rows } from './summary.js';

const KEY = 'mushaf.link';
let link = null, timer, running = null, version = 0, applying = false, status = '';
const listeners = new Set();
try { link = JSON.parse(localStorage.getItem(KEY)); } catch { /* غير مربوط */ }

const persist = () => { try { if (link) localStorage.setItem(KEY, JSON.stringify(link)); else localStorage.removeItem(KEY); } catch { /* ممتلئ */ } };
const tell = (changed = false) => { for (const f of listeners) f(changed); };
export const onSync = f => listeners.add(f);
export const linked = () => Boolean(link);
export const info = () => ({ at: link?.at ?? null, dirty: Boolean(link?.dirty), status, busy: Boolean(running) });

function payload() { const { settings, ...state } = store.S; return state; }

async function call(body) {
  // نص عادي حتى لا يحتاج الطلب إذنًا مسبقًا من المتصفح
  const res = await fetch(link.url, { method: 'POST', body: JSON.stringify({ key: link.key, ...body }), redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
  if (!res.ok) throw new Error(`http ${res.status}`);
  const out = JSON.parse(await res.text());
  if (out.error) throw Object.assign(new Error(out.error), { code: out.error });
  return out;
}

function absorb(remote) {
  const before = canon(payload());
  applying = true;
  store.applyState(mergeState(payload(), remote, link.rev == null));
  applying = false;
  return canon(payload()) !== before;
}

async function run() {
  let changed = false;
  if (!link.dirty && link.rev != null) {
    const out = await call({ op: 'check', rev: link.rev });
    if (out.state) { changed = absorb(out.state); link.dirty = canon(payload()) !== canon(out.state); }
    link.rev = out.rev;
    if (!link.dirty) { link.at = Date.now(); return changed; }
  }
  for (let i = 0; i < 4; i++) {
    const sent = version, out = await call({ op: 'save', rev: link.rev ?? -1, state: payload(), rows: rows() });
    if (out.saved) { link.rev = out.rev; link.dirty = version !== sent; link.at = Date.now(); return changed; }
    if (out.state) changed = absorb(out.state) || changed;
    link.rev = out.rev; persist();
  }
  throw new Error('busy');
}

export function sync() {
  if (!link) return Promise.resolve();
  clearTimeout(timer); timer = 0;
  running ??= (async () => {
    let changed = false;
    tell();
    try { changed = await run(); status = ''; } catch (e) {
      status = e.code === 'key' ? 'key' : navigator.onLine === false ? 'offline' : 'error';
    }
    running = null;
    if (link) persist();
    tell(changed);
    if (link?.dirty && !status) schedule();
  })();
  return running;
}
// التغييرات المتتابعة تُرسل معًا، دون أن يؤجل كل تغيير ما قبله
function schedule(ms = 3000) { timer ||= setTimeout(sync, ms); }

export const isLinkedTo = (text) => { const p = parseLink(text); return Boolean(p && link && p.url === link.url && p.key === link.key); };
export const validLink = text => Boolean(parseLink(text));
export async function connect(text) {
  const parsed = parseLink(text);
  if (!parsed) return 'format';
  const old = link;
  try { localStorage.setItem('mushaf.before-link', store.exportJSON()); } catch { /* نسخة احتياطية قبل أول دمج */ }
  try { localStorage.setItem('mushaf.recovered', '1'); } catch { /* الدمج الجديد لا يترك شيئًا */ }
  link = { ...parsed, rev: null, dirty: true, at: null };
  await sync();
  if (status) { const s = status; link = old; status = ''; persist(); tell(); return s; }
  return '';
}
export function disconnect() { link = null; status = ''; clearTimeout(timer); timer = 0; persist(); tell(); }

export function start() {
  // قبل متابعة التغييرات تُعلَّم الحالة المستعادة لتُرسل في أول مزامنة
  const back = link ? store.recoverBeforeLink(adoptKhatma) : 0;
  if (back) { link.dirty = true; persist(); }
  store.onChange(() => { if (!link || applying) return; version++; link.dirty = true; persist(); schedule(); });
  addEventListener('online', sync);
  document.addEventListener('visibilitychange', () => { if (!link) return; if (!document.hidden || link.dirty) sync(); });
  sync();
  return back;
}
