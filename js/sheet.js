// لوحة التفسير الميسر
import * as K from './quran.js';
import { S, isMarked, toggleMark, isStop, setStop } from './store.js';
import { $, esc, toast } from './ui.js';
import * as R from './reader.js';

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
  ayah = a;
  el.dataset.side = R.sideFor(a);
  el.hidden = false; el.style.transform = '';
  $('#t-title').textContent = K.ayahRef(a);
  $('#t-prev').disabled = a === 0; $('#t-next').disabled = a === 6235;
  paintMark();
  R.select(a);
  const verse = `<p class="verse clip">${esc(K.ayahText(a))}\u00a0<i>\u06dd${K.ar(K.numberOf(a))}</i></p>`;
  body.innerHTML = `${verse}<p class="muted">يُحمّل التفسير…</p>`; body.scrollTop = 0;
  try {
    const T = await K.loadTafsir();
    if (ayah !== a) return;
    const s = K.surahOf(a), first = K.numberOf(a) === 1 && T.intro[s + 1];
    body.innerHTML = `${verse}
      <section class="tafsir"><h3>التفسير الميسر</h3><p>${rich(T.tafsir[a])}</p>
      ${first ? `<details><summary>عن السورة: تسميتها ومقاصدها</summary>${intro(first)}</details>` : ''}</section>`;
    unclip();
  } catch {
    if (ayah !== a) return;
    body.innerHTML = `${verse}<p class="muted">لم يُحمّل التفسير. اتصل بالإنترنت مرة واحدة ليُحفظ على جهازك.</p><button class="btn" id="t-retry" type="button">إعادة المحاولة</button>`;
    $('#t-retry').onclick = () => open(a);
  }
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
  el.hidden = true; ayah = null; R.select(null);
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
$('#t-close').onclick = close;
$('#t-prev').onclick = () => open(ayah - 1);
$('#t-next').onclick = () => open(ayah + 1);
$('#t-mark').onclick = () => { toast(toggleMark(ayah) ? 'أُضيفت العلامة، تجدها في الفهرس' : 'أُزيلت العلامة'); paintMark(); };
$('#t-stop').onclick = () => {
  const on = !isStop(ayah);
  setStop(on ? { kind: 'stop', p: K.pageOf(ayah), a: ayah } : null);
  R.paintStop(); paintMark();
  toast(on ? 'حُفظ موضع التوقف، تجده في صفحة اليوم' : 'أُزيل موضع التوقف');
};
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
