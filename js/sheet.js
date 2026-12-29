// لوحة التفسير الميسر
import * as K from './quran.js';
import { S, set, isMarked, toggleMark, isStop, setStop } from './store.js';
import { $, $$, esc, toast } from './ui.js';
import * as R from './reader.js';
import * as A from './audio.js';

const el = $('#sheet'), body = $('#t-body');
let ayah = null, opener = null;

// ما بين ﴿﴾ قرآن، فيُكتب بخط المصحف
const rich = t => esc(t).replace(/﴿[^﴾]*﴾/g, m => `<q>${m}</q>`);
const isOpen = () => !el.hidden;

export async function open(a) {
  if (!isOpen()) {
    opener = document.activeElement;
    history.pushState({ sheet: 1 }, '');
  }
  if (a !== ayah) A.stop();
  ayah = a;
  el.dataset.side = R.sideFor(a);
  el.hidden = false; el.style.transform = '';
  $('#t-title').textContent = K.ayahRef(a);
  $('#t-prev').disabled = a === 0; $('#t-next').disabled = a === 6235;
  paintMark();
  R.select(a);
  body.scrollTop = 0;
  await show();
}
const verse = a => `<p class="verse clip">${esc(K.ayahText(a))}\u00a0<i>\u06dd${K.ar(K.numberOf(a))}</i></p>`;
async function show() {
  const a = ayah, tab = S.settings.tab;
  for (const b of $$('[data-tab]', el)) b.setAttribute('aria-selected', b.dataset.tab === tab);
  body.innerHTML = `${verse(a)}<p class="muted">يُحمّل…</p>`;
  try {
    const html = await (tab === 'words' ? wordsHTML(a) : tafsirHTML(a));
    if (ayah !== a || S.settings.tab !== tab) return;
    body.innerHTML = verse(a) + html;
    unclip();
  } catch {
    if (ayah !== a) return;
    body.innerHTML = `${verse(a)}<p class="muted">لم يكتمل التحميل. اتصل بالإنترنت مرة واحدة ليُحفظ على جهازك.</p><button class="btn" id="t-retry" type="button">إعادة المحاولة</button>`;
    $('#t-retry').onclick = show;
  }
}
async function tafsirHTML(a) {
  const T = await K.loadTafsir(), first = K.numberOf(a) === 1 && T.intro[K.surahOf(a) + 1];
  return `<section class="tafsir"><p>${rich(T.tafsir[a])}</p>${first ? `<details><summary>عن السورة: تسميتها ومقاصدها</summary>${intro(first)}</details>` : ''}</section>`;
}
async function wordsHTML(a) {
  const list = (await K.loadWords())[a];
  if (!list) return '<p class="empty">ليس في هذه الآية كلمات تحتاج إلى بيان في كتاب «الميسر في غريب القرآن».</p>';
  return `<dl class="words">${list.map(([w, m]) => `${w ? `<dt>${esc(w)}</dt>` : ''}<dd>${rich(m)}</dd>`).join('')}</dl>`;
}
// الآية الطويلة تُختصر إلى سطرين ليظهر التفسير مباشرة
function unclip() {
  const v = $('.verse', body);
  if (v.scrollHeight <= v.clientHeight + 8) { v.classList.remove('clip'); return; }
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'more'; b.textContent = 'عرض الآية كاملة';
  b.onclick = () => { v.classList.remove('clip'); b.remove(); };
  v.after(b);
}
function intro(t) {
  return t.split(/\n+/).map(x => x.trim()).filter(Boolean)
    .map(x => (x.startsWith('•') ? `<p>${rich(x.slice(1).trim())}</p>` : `<h4>${esc(x)}</h4>`)).join('');
}
function hide() {
  if (!isOpen()) return;
  el.hidden = true; ayah = null; A.stop(); R.select(null);
  if (opener?.isConnected) opener.focus({ preventScroll: true });
}
export function close() {
  if (!isOpen()) return;
  if (history.state?.sheet) history.back(); // popstate يخفي اللوحة
  else hide();
}
export { isOpen, hide };
export const currentAyah = () => ayah;

function paintMark() {
  const on = isMarked(ayah), b = $('#t-mark');
  b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
  b.querySelector('span').textContent = on ? 'إزالة العلامة' : 'علامة';
  const st = isStop(ayah), s = $('#t-stop');
  s.classList.toggle('on', st); s.setAttribute('aria-pressed', st);
  s.querySelector('span').textContent = st ? 'إزالة التوقف' : 'توقفت هنا';
}
const shareText = () => `﴿${K.ayahText(ayah).replace('۞ ', '')}﴾\n[${K.ayahRef(ayah)}]`;

addEventListener('popstate', hide);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen() && !$('#dlg').open) close(); });
for (const b of $$('[data-tab]', el)) b.onclick = () => { if (S.settings.tab === b.dataset.tab) return; set('tab', b.dataset.tab); body.scrollTop = 0; show(); };
$('#t-close').onclick = close;
$('#t-prev').onclick = () => open(ayah - 1);
$('#t-next').onclick = () => open(ayah + 1);
$('#t-mark').onclick = () => { toast(toggleMark(ayah) ? 'أُضيفت العلامة، تجدها في الفهرس' : 'أُزيلت العلامة'); paintMark(); };
$('#t-stop').onclick = () => {
  const on = !isStop(ayah), before = S.stop;
  setStop(on ? { kind: 'stop', p: K.pageOf(ayah), a: ayah } : null);
  R.paintStop(); paintMark();
  if (on) toast('حُفظ موضع التوقف، تجده في الصفحة الرئيسية');
  else toast('أُزيل موضع التوقف', { label: 'تراجع', ms: 5000, run: () => { setStop(before); R.paintStop(); if (ayah !== null) paintMark(); } });
};
const LISTEN = { idle: ['استماع', '#i-play'], loading: ['إلغاء', '#i-x'], playing: ['إيقاف مؤقت', '#i-pause'], paused: ['متابعة', '#i-play'] };
function paintListen(s) {
  const b = $('#t-listen'), [label, icon] = LISTEN[s];
  b.classList.toggle('on', s !== 'idle'); b.classList.toggle('busy', s === 'loading');
  b.querySelector('span').textContent = label; b.querySelector('use').setAttribute('href', icon);
}
A.onChange(paintListen);
$('#t-listen').onclick = () => A.toggle(ayah);
$('#t-copy').onclick = async () => {
  const T = await K.loadTafsir().catch(() => null);
  const text = shareText() + (T ? `\n\nالتفسير الميسر: ${T.tafsir[ayah]}` : '');
  try { await navigator.clipboard.writeText(text); toast(T ? 'نُسخت الآية وتفسيرها' : 'نُسخت الآية'); } catch { toast('المتصفح منع النسخ'); }
};
$('#t-share').onclick = async () => {
  if (!navigator.share) { $('#t-copy').click(); return; }
  try { await navigator.share({ text: shareText() }); } catch { /* أُلغيت */ }
};

// سحب اللوحة لأسفل لإغلاقها
let y0 = null;
for (const h of [$('#t-grab'), $('header', el)]) {
  h.addEventListener('pointerdown', (e) => { if (e.target.closest('button') || innerWidth >= 900) return; y0 = e.clientY; h.setPointerCapture(e.pointerId); });
  h.addEventListener('pointermove', (e) => { if (y0 !== null) el.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  const end = (e) => { if (y0 === null) return; const d = e.clientY - y0; y0 = null; el.style.transform = ''; if (d > 80) close(); };
  h.addEventListener('pointerup', end); h.addEventListener('pointercancel', () => { y0 = null; el.style.transform = ''; });
}
export const applyFont = () => document.documentElement.style.setProperty('--tafsir', `${S.settings.tafsir}px`);
