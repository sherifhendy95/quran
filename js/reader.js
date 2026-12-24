// عارض المصحف: تقليب أفقي، صفحة كالمصحف أو خط كبير، وعدّ القراءة
import * as K from './quran.js';
import { S, set, isRead, markRead, unmarkRead, setPos, wird, isPageMarked, togglePageMark, isStop } from './store.js';
import { $, $$, esc, toast, theme, dialog } from './ui.js';

const box = $('#slides'), root = $('#reader');
const { ar, PAGE_EM, TOTAL_PAGES } = K;
const BIG_TWO = 700;
let spread = false, big = false, slides = [], cur = 0, page = 1, active = false, pulse = null;
let selected = null, onAyah = () => {}, onTurn = () => {};
let elapsed = 0, skip = false, posDone = false, last = 0, laidW = 0;

const pagesOf = i => (spread ? [2 * i + 1, 2 * i + 2] : [i + 1]);
const slideOf = p => (spread ? (p - 1) >> 1 : p - 1);
export const currentPages = () => pagesOf(cur);
export const isActive = () => active;

/* ---------- رسم الصفحة ---------- */
function headerHTML(s) {
  const { Q } = K;
  const title = `<div class="ln sura" role="heading" aria-level="2"><svg aria-hidden="true"><use href="#frame"/></svg><b>سُورَةُ ${Q.surahs[s].name}</b></div>`;
  return title + (s === 0 || s === 8 ? '' : `<div class="ln bsm"><span>${K.basmala()}</span></div>`);
}

function segments(from, to) {
  const { Q } = K;
  const out = [];
  for (let w = from; w < to;) {
    const a = K.floorIndex(Q.ayahs, w), end = K.wordEnd(a), stop = Math.min(end, to);
    const starts = w === Q.ayahs[a];
    const text = Q.words.slice(w, stop).join(' ');
    const no = stop === end ? `\u00a0<i>\u06dd${ar(K.numberOf(a))}</i>` : '';
    out.push(`<span class="a${isStop(a) ? ' stop' : ''}" data-a="${a}"${starts ? ` tabindex="0" role="button" aria-label="${esc(K.ayahRef(a))}، عرض التفسير"` : ''}>${text}${no}</span>`);
    w = stop;
  }
  return out.join(' ');
}

function pageHTML(p) {
  const { Q } = K;
  const from = Q.pages[p - 1], to = Q.pages[p] ?? Q.words.length;
  const startsAt = new Map(Q.surahFirst.map((a, s) => [Q.ayahs[a], s]));
  let html = '';
  if (big) {
    let w = from;
    while (w < to) {
      if (startsAt.has(w)) html += headerHTML(startsAt.get(w));
      let e = to;
      for (const s of startsAt.keys()) if (s > w && s < e) e = s;
      html += `<p class="flow">${segments(w, e)}</p>`;
      w = e;
    }
  } else {
    for (let i = K.floorIndex(Q.lines, from); i < Q.lines.length && Q.lines[i] < to; i++) {
      const w = Q.lines[i], e = Q.lines[i + 1] ?? Q.words.length, wide = Q.widths[i] / 100;
      if (startsAt.has(w)) html += headerHTML(startsAt.get(w));
      const lastOfSurah = e === Q.words.length || startsAt.has(e);
      if (p < 3 || wide < 9.5 || (lastOfSurah && wide < 11)) html += `<div class="ln"><div class="c">${segments(w, e)}</div></div>`;
      else html += `<div class="ln"><div class="j" style="--sx:${Math.min(1.1, PAGE_EM * .985 / wide).toFixed(4)}">${segments(w, e)}</div></div>`;
    }
  }
  return `<article class="pg${p < 3 && !big ? ' open' : ''}" data-p="${p}" aria-label="صفحة ${ar(p)}">${html}</article>`;
}

function fill(i) {
  const el = slides[i];
  if (!el || el.dataset.on) return;
  el.dataset.on = '1';
  el.innerHTML = `<div class="spread">${pagesOf(i).map(pageHTML).join('')}</div>`;
  ribbons(el);
  if (selected !== null) paint(el);
}
// شريط العلامة يتدلى من أعلى الصفحة عند حافتها الخارجية
function ribbons(el) {
  for (const r of $$('.rib', el)) r.remove();
  for (const p of pagesOf(+el.dataset.i)) {
    if (isPageMarked(p)) el.insertAdjacentHTML('beforeend', `<i class="rib${spread && p % 2 ? ' right' : ''}" aria-hidden="true"></i>`);
  }
}
function markPage(p) {
  toast(togglePageMark(p, K.ayahOnPage(p)) ? `وُضعت علامة على صفحة ${ar(p)}، تجدها في صفحة اليوم` : `أُزيلت علامة صفحة ${ar(p)}`);
  ribbons(slides[cur]); chrome();
}
function askMark() {
  const ps = currentPages();
  if (ps.length === 1) { markPage(ps[0]); return; }
  dialog(`<h2>علامة على أي صفحة؟</h2><div class="acts">${ps.map(p => `<button class="btn quiet" type="button" data-p="${p}">${isPageMarked(p) ? 'أزل علامة صفحة' : 'صفحة'} ${ar(p)}</button>`).join('')}</div>`, (d) => {
    for (const b of $$('[data-p]', d)) b.onclick = () => { d.close(); markPage(+b.dataset.p); };
  });
}
function window_(i) {
  for (let k = Math.max(0, i - 2); k <= Math.min(slides.length - 1, i + 2); k++) fill(k);
  for (const el of box.querySelectorAll('[data-on]')) {
    if (Math.abs(+el.dataset.i - i) > 4) { el.innerHTML = ''; delete el.dataset.on; }
  }
}

/* ---------- المقاسات ---------- */
function layout() {
  if (!active) return;
  const w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;
  const wasSpread = spread, wasBig = big;
  big = S.settings.view === 'big';
  const pad = w < 600 ? 12 : 44, vpad = w < 600 ? 10 : 44;
  const byH = (h - vpad) / 15 / 1.72;
  const side = w < 900 ? 10 : 28, twoW = (w / 2 - side * 2 - (w < 900 ? 0 : 16)) / PAGE_EM, mode = S.settings.pages;
  // الخط الكبير يحتاج شاشة عريضة ليتسع لصفحتين
  spread = big ? mode === 'two' && w >= BIG_TWO : mode === 'auto' ? w > h * 1.2 && Math.min(byH, twoW) >= 17 : mode === 'two';
  root.style.setProperty('--bw', `${Math.min(700, spread ? w / 2 - side * 2 - 1 : w - 36)}px`);
  const byW = spread ? twoW : (w - pad * 2) / PAGE_EM;
  let fs = Math.min(byH, byW), lh;
  // الشاشة القصيرة: خط أوضح مع تمرير رأسي بدل تصغير الصفحة كلها
  if ((fs < 15.5 && byW > fs) || h < 420) { fs = Math.min(26, byW); lh = fs * 1.85; }
  else lh = Math.min((h - vpad) / 15, fs * 2.15);
  root.style.setProperty('--fs', `${(big ? S.settings.big : fs).toFixed(3)}px`);
  root.style.setProperty('--lh', `${lh.toFixed(3)}px`);
  root.style.setProperty('--side', `${side}px`);
  root.classList.toggle('big', big); root.classList.toggle('two', spread);
  if (!slides.length || wasSpread !== spread || wasBig !== big) {
    const n = spread ? TOTAL_PAGES / 2 : TOTAL_PAGES;
    box.innerHTML = Array.from({ length: n }, (_, i) => `<div class="slide" data-i="${i}"></div>`).join('');
    slides = [...box.children];
  }
  cur = slideOf(page); laidW = w;
  window_(cur); jump(cur); chrome();
}
function jump(i, smooth) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.scrollTo({ left: -i * box.clientWidth, behavior: smooth && !calm ? 'smooth' : 'instant' });
}

/* ---------- الشريط العلوي والسفلي ---------- */
export function chrome() {
  if (!active) return;
  const { Q } = K, ps = currentPages();
  const names = [...new Set(ps.flatMap(K.surahsOn))].map(s => Q.surahs[s].name);
  $('#r-surah').textContent = names.length > 2 ? `${names[0]} – ${names.at(-1)}` : names.join('، ');
  $('#r-juz').textContent = `الجزء ${ar(K.juzOfPage(ps[0]))}، ${K.quarterLabel(ps.at(-1))}`;
  $('#r-page').textContent = `صفحة ${ps.map(ar).join(' و')}`;
  $('#r-page').setAttribute('aria-label', `صفحة ${ps.map(ar).join(' و')}، انتقل إلى صفحة أخرى`);
  scrub(ps);
  const read = ps.every(isRead), btn = $('#r-read');
  btn.setAttribute('aria-pressed', read);
  btn.classList.toggle('on', read);
  $('#r-readlabel').textContent = read ? 'مقروءة' : 'قرأتها';
  const w = wird(); let t = '';
  if (w && !w.khatmaDone) {
    const left = w.pages.length - w.done.length;
    t = left ? `بقي ${ar(left)} من الورد` : 'تم ورد اليوم';
  }
  $('#r-wird').textContent = t;
  const v = $('#r-view');
  v.setAttribute('aria-label', big ? 'عرض الصفحة كالمصحف' : 'عرض بخط كبير'); v.title = v.getAttribute('aria-label');
  v.classList.toggle('on', big);
  const mk = $('#r-mark'), marked = ps.some(isPageMarked);
  mk.classList.toggle('on', marked); mk.setAttribute('aria-pressed', marked);
  mk.setAttribute('aria-label', marked && ps.length === 1 ? 'إزالة علامة الصفحة' : 'ضع علامة على الصفحة'); mk.title = mk.getAttribute('aria-label');
  const pg = $('#r-pages');
  pg.setAttribute('aria-label', spread ? 'عرض صفحة واحدة' : 'عرض صفحتين'); pg.title = pg.getAttribute('aria-label');
  pg.querySelector('use').setAttribute('href', spread ? '#i-one' : '#i-two');
  const dark = document.documentElement.dataset.theme === 'dark', b = $('#r-theme');
  b.setAttribute('aria-label', dark ? 'الوضع النهاري' : 'الوضع الليلي'); b.title = b.getAttribute('aria-label');
  b.querySelector('use').setAttribute('href', dark ? '#i-sun' : '#i-moon');
  $('#r-prev').disabled = cur === 0; $('#r-next').disabled = cur === slides.length - 1;
}

/* ---------- شريط التنقل بالأحزاب والصفحات ---------- */
const range = $('#r-range'), bubble = $('#r-bubble');
let dragging = false, targets = [null, null];
function scrub(ps) {
  const h = K.hizbOfPage(ps.at(-1)), atStart = ps.includes(K.pageOf(K.hizbStart(h)));
  // من وسط الحزب يعود الزر الأيمن إلى أوله، ومن أوله إلى الحزب السابق
  targets = [atStart ? h - 1 : h, h + 1];
  [['#r-hprev', targets[0]], ['#r-hnext', targets[1]]].forEach(([id, t]) => {
    const b = $(id), ok = t >= 1 && t <= 60;
    b.disabled = !ok; b.innerHTML = ok ? `<span>الحزب</span> ${ar(t)}` : '';
    b.setAttribute('aria-label', ok ? `انتقل إلى أول الحزب ${ar(t)}` : 'لا يوجد حزب');
  });
  if (!dragging) range.value = ps[0];
  range.setAttribute('aria-valuetext', `صفحة ${ps.map(ar).join(' و')}`);
  // خط قصير لكل حزب، وأطول لأول الجزء، ودائرة لكل علامة
  const x = p => 604 - p;
  $('#r-ticks').innerHTML = `<path class="base" d="M0 10H603"/><path class="fill" d="M${x(ps[0])} 10H603"/>`
    + Array.from({ length: 60 }, (_, i) => { const v = x(K.pageOf(K.hizbStart(i + 1))), l = i % 2 ? 3 : 6; return `<path class="t" d="M${v} ${10 - l}V${10 + l}"/>`; }).join('')
    + S.pageMarks.map(m => `<path class="m" d="M${x(m.p)} 1V19"/>`).join('');
}
function showBubble() {
  const p = +range.value;
  bubble.hidden = false;
  bubble.innerHTML = `<b>صفحة ${ar(p)}</b><span>${K.Q.surahs[K.surahsOn(p).at(-1)].name}، الحزب ${ar(K.hizbOfPage(p))}</span>`;
  const w = range.clientWidth - 22, at = 11 + w * (604 - p) / 603, half = bubble.offsetWidth / 2, r = range.getBoundingClientRect();
  bubble.style.left = `${Math.min(innerWidth - half - 6 - r.left, Math.max(half + 6 - r.left, at))}px`;
}
range.addEventListener('input', () => { dragging = true; showBubble(); });
range.addEventListener('change', () => { dragging = false; bubble.hidden = true; goPage(+range.value); });
for (const e of ['pointercancel', 'blur']) range.addEventListener(e, () => { dragging = false; bubble.hidden = true; });
$('#r-hprev').onclick = () => goAyah(K.hizbStart(targets[0]));
$('#r-hnext').onclick = () => goAyah(K.hizbStart(targets[1]));

/* ---------- عدّ القراءة ---------- */
// الصفحة تُحسب مقروءة حين يصفحها القارئ إلى التالية، لا أثناء وقوفه عليها
function resetTimer() { elapsed = 0; skip = false; posDone = false; }
function complete(pages) {
  if (markRead(pages)) toast('تم ورد اليوم، تقبّل الله منك');
}
function turned(i) {
  // أقل من ثانية تقليب سريع، وskip تعني أن القارئ أزال العلامة بنفسه
  if (elapsed < 1) return false;
  if (S.settings.count === 'turn' && !skip) complete(pagesOf(i));
  return true;
}
setInterval(() => {
  const now = performance.now(), dt = Math.min(1, (now - last) / 1000); last = now;
  if (!active || document.hidden) return;
  elapsed += dt;
  if (!posDone && elapsed > 3) { posDone = true; const p = currentPages(); if (!p.includes(S.pos?.page)) setPos(p[0]); }
}, 250);

/* ---------- التنقل ---------- */
function settle(i) {
  if (i === cur || !slides[i]) return;
  const read = i === cur + 1 && turned(cur);
  cur = i; page = pagesOf(i)[0]; remember();
  if (read) setPos(page); // القارئ انتقل إليها قراءةً، فهي موضعه الآن
  window_(i); chrome(); resetTimer(); onTurn();
}
const remember = () => { try { sessionStorage.setItem('page', page); } catch { /* غير متاح */ } };
let scrollTick;
box.addEventListener('scroll', () => {
  cancelAnimationFrame(scrollTick);
  scrollTick = requestAnimationFrame(() => {
    if (!active || !box.clientWidth || box.clientWidth !== laidW) return; // أثناء تغيّر المقاس
    const i = Math.round(-box.scrollLeft / box.clientWidth);
    if (slides[i]) settle(i);
  });
}, { passive: true });

export function goPage(p, smooth = false) {
  page = Math.min(TOTAL_PAGES, Math.max(1, p)); remember();
  if (!active || !slides.length) return;
  const i = slideOf(page), near = Math.abs(i - cur) === 1;
  window_(i);
  if (near && smooth) { jump(i, true); return; }
  if (i !== cur) { cur = i; resetTimer(); }
  jump(i); chrome();
}
export function goAyah(a, flash = true) {
  goPage(K.pageOf(a));
  if (flash) { pulse = a; showPulse(); }
}
function showPulse() {
  if (pulse === null || !active || !slides.length) return;
  const els = box.querySelectorAll(`[data-a="${pulse}"]`);
  els.forEach((e) => { e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); });
  els[0]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (els.length) pulse = null;
}

function paint(scope = box) {
  for (const e of scope.querySelectorAll('.a.sel')) if (+e.dataset.a !== selected) e.classList.remove('sel');
  if (selected !== null) for (const e of scope.querySelectorAll(`[data-a="${selected}"]`)) e.classList.add('sel');
}
export function select(a) {
  selected = a; paint();
  if (a !== null && !currentPages().includes(K.pageOf(a))) goPage(K.pageOf(a), true);
}
// في العرض المزدوج تُفتح لوحة التفسير فوق الصفحة المقابلة للآية
export function paintStop() {
  for (const e of $$('.a.stop', box)) e.classList.remove('stop');
  if (S.stop?.kind === 'stop') for (const e of $$(`[data-a="${S.stop.a}"]`, box)) e.classList.add('stop');
}
export const sideFor = a => (spread && K.pageOf(a) % 2 === 0 ? 'right' : 'left');

/* ---------- الدخول والخروج ---------- */
let lock = null;
async function wake(on) {
  try {
    if (on && S.settings.awake && !document.hidden) lock ??= await navigator.wakeLock?.request('screen');
    else { await lock?.release(); lock = null; }
    lock?.addEventListener('release', () => { lock = null; }, { once: true });
  } catch { lock = null; }
}
document.addEventListener('visibilitychange', () => { if (active) { wake(!document.hidden); chrome(); } });

export function enter() {
  root.hidden = false; active = true; last = performance.now();
  layout(); repaint(); resetTimer(); showPulse(); wake(true); K.loadTafsir().catch(() => {});
}
export function repaint() { chrome(); paintStop(); for (const el of $$('[data-on]', box)) ribbons(el); }
export function leave() {
  // لا صفحة بعد الأخيرة تُصفح إليها، فتُحسب عند الخروج منها
  if (active && slides.length && cur === slides.length - 1) turned(cur);
  active = false; root.hidden = true; wake(false); }
export function setPage(p) { page = p; }
export function refresh() { slides = []; layout(); }

export function setup(handlers) {
  onAyah = handlers.ayah; onTurn = handlers.turn;
  box.addEventListener('click', (e) => {
    const a = e.target.closest('.a');
    onAyah(a ? +a.dataset.a : null);
  });
  box.addEventListener('keydown', (e) => {
    const a = e.target.closest('.a');
    if (a && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onAyah(+a.dataset.a); }
  });
  addEventListener('keydown', (e) => {
    if (!active || e.target.matches('input,select,textarea') || $('#dlg').open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'PageDown') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); step(-1); }
  });
  const step = d => goPage(pagesOf(Math.min(slides.length - 1, Math.max(0, cur + d)))[0], true);
  $('#r-next').onclick = () => step(1);
  $('#r-prev').onclick = () => step(-1);
  $('#r-read').onclick = () => {
    const ps = currentPages();
    if (ps.every(isRead)) { unmarkRead(ps); skip = true; } else { complete(ps); skip = false; }
    chrome();
  };
  $('#r-theme').onclick = () => { theme.toggle(); chrome(); };
  $('#r-mark').onclick = askMark;
  $('#r-pages').onclick = () => {
    const keep = currentPages().includes(S.pos?.page) ? S.pos.page : currentPages()[0];
    if (big && box.clientWidth < BIG_TWO) set('view', 'mushaf'); // لا تتسع الشاشة لصفحتين بخط كبير
    set('pages', spread ? 'one' : 'two'); page = keep; layout(); resetTimer();
    if (spread && box.clientWidth < 600) toast('أدر الهاتف بالعرض لتكبر الصفحتان');
  };
  $('#r-view').onclick = handlers.view;
  $('#r-page').onclick = handlers.jump;
  let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(layout, 60); }).observe(box);
}
