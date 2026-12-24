// عارض المصحف: صفحات كتاب، تقليب ورقي يتبع الإصبع، وعدّ القراءة
import * as K from './quran.js';
import { S, set, isRead, markRead, unmarkRead, setPos, wird, isPageMarked, togglePageMark, isStop } from './store.js';
import { $, $$, esc, toast, theme } from './ui.js';

const box = $('#slides'), root = $('#reader');
const { ar, PAGE_EM, TOTAL_PAGES } = K;
const BIG_TWO = 700, TIGHT = .07; // تقريب الكلمات بوحدة em
let spread = false, big = false, cur = 0, page = 1, active = false, pulse = null;
let slides = new Map(), count = 0; // الصفحات القريبة فقط موجودة في الوثيقة
let selected = null, onAyah = () => {}, onTurn = () => {};
let elapsed = 0, skip = false, posDone = false, last = 0;

const pagesOf = i => (spread ? [2 * i + 1, 2 * i + 2] : [i + 1]);
const slideOf = p => (spread ? (p - 1) >> 1 : p - 1);
const calm = () => S.settings.turn === 'none' || matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  let gaps = to - from - 1;
  for (let w = from; w < to;) {
    const a = K.floorIndex(Q.ayahs, w), end = K.wordEnd(a), stop = Math.min(end, to);
    const starts = w === Q.ayahs[a];
    const text = Q.words.slice(w, stop).join(' ');
    const no = stop === end ? `\u00a0<i>\u06dd${ar(K.numberOf(a))}</i>` : '';
    if (no) gaps++;
    out.push(`<span class="a${isStop(a) ? ' stop' : ''}" data-a="${a}"${starts ? ` tabindex="0" role="button" aria-label="${esc(K.ayahRef(a))}، عرض التفسير"` : ''}>${text}${no}</span>`);
    w = stop;
  }
  return { html: out.join(' '), gaps };
}

function textHTML(p) {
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
      html += `<p class="flow">${segments(w, e).html}</p>`;
      w = e;
    }
  } else {
    for (let i = K.floorIndex(Q.lines, from); i < Q.lines.length && Q.lines[i] < to; i++) {
      const w = Q.lines[i], e = Q.lines[i + 1] ?? Q.words.length, seg = segments(w, e);
      const raw = Q.widths[i] / 100, wide = raw - seg.gaps * TIGHT;
      if (startsAt.has(w)) html += headerHTML(startsAt.get(w));
      const lastOfSurah = e === Q.words.length || startsAt.has(e);
      if (p < 3 || raw < 9.5 || (lastOfSurah && raw < 11)) html += `<div class="ln"><div class="c">${seg.html}</div></div>`;
      else html += `<div class="ln"><div class="j" style="--sx:${Math.min(1.13, PAGE_EM * .985 / wide).toFixed(4)}">${seg.html}</div></div>`;
    }
  }
  return `<article class="pg${p < 3 && !big ? ' open' : ''}" data-p="${p}" aria-label="صفحة ${ar(p)}">${html}</article>`;
}

// ورقة كاملة: رأس فيه السورة والجزء والعلامة، والنص، وذيل فيه رقم الصفحة. الصفحات الفردية يمين الكتاب
function leafHTML(p) {
  const { Q } = K, right = p % 2 === 1;
  const names = K.surahsOn(p).map(s => Q.surahs[s].name), on = isPageMarked(p);
  const title = names.length > 2 ? `${names[0]} – ${names.at(-1)}` : names.join('، ');
  const mark = `<button class="ribbon" type="button" data-mark="${p}" aria-pressed="${on}" aria-label="علامة على صفحة ${ar(p)}"><svg viewBox="0 0 20 34"><path d="M3 0H17V31L10 24.500 3 31z"/></svg></button>`;
  const name = `<button class="lname" type="button" data-bars>${title}</button>`, juz = `<button class="ljuz" type="button" data-bars>الجزء ${ar(K.juzOfPage(p))}</button>`;
  const q = K.quarterOn(p);
  // سُمك حافة الورق يتبع ما مضى يمينًا وما بقي يسارًا
  const sheets = 1 + Math.round(5 * (right ? p : TOTAL_PAGES - p) / TOTAL_PAGES);
  return `<section class="leaf ${right ? 'r' : 'l'}" style="--n:${sheets}">
    <header>${right ? mark + name + juz : name + juz + mark}</header>${textHTML(p)}
    <footer><span class="lq">${q ?? ''}</span><button class="lno" type="button" data-bars aria-label="صفحة ${ar(p)}، إظهار الأدوات"><svg aria-hidden="true"><use href="#medal"/></svg><b>${ar(p)}</b></button><span></span></footer></section>`;
}

function slide(i) {
  let el = slides.get(i);
  if (!el) {
    el = document.createElement('div');
    el.className = 'slide'; el.dataset.i = i; el.inert = true;
    el.innerHTML = `<div class="scroll">${pagesOf(i).map(leafHTML).join('')}</div>`;
    slides.set(i, el); box.append(el);
    if (selected !== null) paint(el);
  }
  return el;
}
function window_(i) {
  for (let k = Math.max(0, i - 1); k <= Math.min(count - 1, i + 1); k++) slide(k);
  for (const [k, el] of slides) {
    if (Math.abs(k - i) > 2) { el.remove(); slides.delete(k); } else { el.classList.toggle('on', k === i); el.classList.toggle('up', k === i); el.classList.toggle('far', Math.abs(k - i) > 1); el.inert = k !== i; }
  }
}
function ribbons() {
  for (const b of $$('[data-mark]', box)) b.setAttribute('aria-pressed', isPageMarked(+b.dataset.mark));
}
function markPage(p) {
  toast(togglePageMark(p, K.ayahOnPage(p)) ? `وُضعت علامة على صفحة ${ar(p)}، تجدها في صفحة اليوم` : `أُزيلت علامة صفحة ${ar(p)}`);
  ribbons(); chrome();
}

/* ---------- المقاسات ---------- */
let laid = '';
function layout() {
  if (!active) return;
  const w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;
  finish();
  big = S.settings.view === 'big';
  const roomy = w >= 700 && h >= 600, probe = getComputedStyle($('#probe'));
  const head = roomy ? 50 : 40, foot = roomy ? 52 : 42;
  const free = h - parseFloat(probe.paddingTop) - parseFloat(probe.paddingBottom) - head - foot - (roomy ? 10 : 2);
  const byH = free / 15 / 1.66, mode = S.settings.pages;
  const side2 = w < 900 ? 16 : Math.max(40, w * .034), side1 = w < 600 ? 15 : 52;
  const twoW = (w / 2 - side2 * 2) / PAGE_EM;
  // الخط الكبير يحتاج شاشة عريضة ليتسع لصفحتين
  spread = big ? mode === 'two' && w >= BIG_TWO : mode === 'auto' ? w > h * 1.15 && Math.min(byH, twoW) >= 17 : mode === 'two';
  const side = spread ? side2 : side1, byW = spread ? twoW : (w - side * 2) / PAGE_EM;
  let fs = Math.min(byH, byW), lh;
  // الشاشة القصيرة: خط أوضح مع تمرير رأسي بدل تصغير الصفحة كلها
  if ((fs < 15.5 && byW > fs) || h < 420) { fs = Math.min(27, byW); lh = fs * 1.85; }
  else lh = Math.min(free / 15, fs * 2.15);
  const css = { '--fs': `${(big ? S.settings.big : fs).toFixed(3)}px`, '--lh': `${lh.toFixed(3)}px`, '--side': `${side}px`, '--head': `${head}px`, '--foot': `${foot}px`, '--bw': `${Math.min(720, (spread ? w / 2 : w) - side * 2)}px` };
  for (const k in css) root.style.setProperty(k, css[k]);
  root.classList.toggle('big', big); root.classList.toggle('two', spread);
  const key = `${spread}|${big}`;
  if (laid !== key) { laid = key; box.replaceChildren(); slides = new Map(); }
  count = spread ? TOTAL_PAGES / 2 : TOTAL_PAGES;
  cur = slideOf(page);
  window_(cur); chrome();
}

/* ---------- تقليب الورق ---------- */
// الورقة تنثني حول خط يتبع الإصبع: ما وراء الخط يُعكس عليه فيظهر ظهر الورقة، وتحته العرض التالي.
// كل الحركة transform على طبقات جاهزة، فلا يُعاد رسم النص أثناءها
let flip = null;
const M = (...v) => new DOMMatrix(v.length ? v : [1, 0, 0, 1, 0, 0]);
const flap = document.createElement('div'), cast = document.createElement('div');
flap.className = 'flap'; cast.className = 'cast'; flap.inert = true;
flap.innerHTML = '<div class="fin"><div class="fpage"></div><i class="curl"></i></div>';
const fin = flap.firstChild, fpage = fin.firstChild, curl = fin.lastChild;

function begin(dir, y = box.clientHeight * .72) {
  const to = cur + dir;
  if (flip || to < 0 || to >= count) return null;
  const from = slide(cur), next = slide(to), W = box.clientWidth, h = box.clientHeight;
  // صفحة واحدة إلى الخلف: الورقة السابقة تعود من اليمين، أي التقليب نفسه معكوسًا في الزمن
  const back = !spread && dir < 0, top = back ? next : from, under = back ? from : next;
  const H = spread ? W / 2 : W, mirror = spread && dir < 0;
  fpage.replaceChildren();
  if (spread) fpage.append($('.scroll', next).children[dir > 0 ? 0 : 1].cloneNode(true));
  fin.style.width = `${H}px`; fin.style.height = `${h}px`;
  box.append(cast, flap);
  for (const [, el] of slides) el.classList.remove('up', 'under');
  top.classList.add('up'); under.classList.add('under');
  flip = { dir, to, top, W, h, H, back, ox: mirror ? W / 2 : 0, S: mirror ? M(-1, 0, 0, 1, W, 0) : M(), y, k: 0, tilt: (y / h - .5) * .55, x: 0, v: 0, want: 0, stiff: 42, goal: null, D: 2 * (W + h) };
  draw(); flip.t = performance.now(); flip.raf = requestAnimationFrame(tick);
  return flip;
}
function draw() {
  const f = flip, p = Math.max(0, Math.min(1, f.back ? 1 - f.x : f.x)), { H, h, y, D } = f;
  const x0 = H * p, room = H - x0;
  // الميل يقل كلما اقترب الخط من الكعب، فلا تنفصل الورقة عنه
  let k = f.tilt * Math.min(1, (1 - p) * 1.6) * Math.min(1, .35 + p * 3);
  k = Math.max(-room / Math.max(1, y), Math.min(room / Math.max(1, h - y), k));
  const n = Math.hypot(1, k), F = f.S.multiply(M(1 / n, -k / n, k / n, 1 / n, x0, y));
  const R = F.multiply(M(-1, 0, 0, 1, 0, 0)).multiply(F.inverse());
  const lift = Math.sin(Math.PI * p);
  // قصّ بمضلع، لا بطبقة مائلة، ليبقى النص حادًا أثناء الحركة
  const at = (x, v) => { const q = F.transformPoint({ x, y: v }); return `${q.x.toFixed(2)}px ${q.y.toFixed(2)}px`; };
  f.top.style.clipPath = flap.style.clipPath = `polygon(${at(0, -D)}, ${at(D, -D)}, ${at(D, D)}, ${at(0, D)})`;
  fin.style.transform = R.translate(f.ox, 0);
  const wide = 24 + lift * Math.min(150, H * .3);
  curl.style.height = cast.style.height = `${D}px`;
  curl.style.transform = M(1, 0, 0, 1, -f.ox, 0).multiply(F).multiply(M(wide / 100, 0, 0, 1, -wide, -D / 2));
  cast.style.transform = F.multiply(M(wide * .9 / 100, 0, 0, 1, -wide * .9, -D / 2));
  curl.style.opacity = Math.min(1, lift * 2.4).toFixed(3); cast.style.opacity = Math.min(1, lift * 1.8).toFixed(3);
}
// نابض مُخمَّد: الإصبع يحدد الهدف، وعند الإفلات تكمل الورقة بسرعتها نفسها
function tick(t) {
  const f = flip; if (!f) return;
  const dt = Math.min(.034, Math.max(.001, (t - f.t) / 1000)); f.t = t;
  const w = f.stiff, d = f.x - f.want, c = f.v + w * d, e = Math.exp(-w * dt);
  f.x = f.want + (d + c * dt) * e; f.v = (f.v - w * c * dt) * e;
  if (f.goal !== null && Math.abs(f.x - f.goal) < .005 && Math.abs(f.v) < .12) { const ok = f.goal === 1, to = f.to; clear(); if (ok) settle(to); return; }
  draw(); f.raf = requestAnimationFrame(tick);
}
function clear() {
  const f = flip; if (!f) return;
  cancelAnimationFrame(f.raf);
  f.top.style.clipPath = '';
  flip = null; flap.remove(); cast.remove();
  for (const [k, el] of slides) { el.classList.remove('under'); el.classList.toggle('up', k === cur); }
}
function glide(goal, v = 0) {
  const f = flip; f.goal = f.want = goal; f.stiff = spread ? 11.5 : 10;
  if (v) f.v = Math.max(-6, Math.min(6, v));
}
// ينهي أي تقليب جارٍ فورًا، قبل تقليب جديد أو تغيير مقاس
function finish() { const f = flip; if (!f) return; const done = f.goal === 1, to = f.to; clear(); if (done) settle(to); }
const step = d => { finish(); turnTo(cur + d); };
function turnTo(i) {
  finish();
  if (i === cur || i < 0 || i >= count) return;
  if (calm() || Math.abs(i - cur) !== 1) { settle(i); return; }
  begin(i - cur); glide(1);
}

/* ---------- السحب ---------- */
let drag = null, swallow = false;
box.addEventListener('pointerdown', (e) => {
  swallow = false;
  if (flip?.goal === 1 && flip.x > .8) finish();
  if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || drag) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, lx: e.clientX, lt: e.timeStamp, v: 0 };
});
box.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.on) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
    if (Math.abs(dx) < 10) return;
    finish();
    drag.on = true; swallow = true; drag.dir = dx > 0 ? 1 : -1; drag.x = e.clientX; // السحب لليمين يفتح الصفحة التالية
    try { box.setPointerCapture(e.pointerId); } catch { /* انتهى اللمس */ }
    drag.flat = calm(); drag.f = drag.flat ? null : begin(drag.dir, Math.max(0, Math.min(box.clientHeight, e.clientY - box.getBoundingClientRect().top)));
    return;
  }
  const dt = Math.max(1, e.timeStamp - drag.lt);
  drag.v = .6 * ((e.clientX - drag.lx) / dt) + .4 * drag.v; drag.lx = e.clientX; drag.lt = e.timeStamp;
  if (drag.f && drag.f === flip) {
    // حافة الورقة تلازم الإصبع، والتحريك لأعلى وأسفل يغيّر ميل الثنية
    const f = drag.f;
    f.want = Math.max(0, Math.min(1, dx * drag.dir * 1.15 / (2 * f.H)));
    f.tilt = Math.max(-.5, Math.min(.5, (f.y / f.h - .5) * .55 - dy / f.h * .5));
  }
});
const drop = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (!d.on) return;
  const dx = (e.clientX - d.x) * d.dir, v = d.v * d.dir, go = e.type === 'pointerup' && (v > .25 || (dx > box.clientWidth * .22 && v > -.15));
  if (d.f && flip === d.f) glide(go ? 1 : 0, v * 1000 * 1.15 / (2 * d.f.H));
  else if (d.flat && go) step(d.dir);
};
box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
box.addEventListener('dragstart', e => e.preventDefault());
let wheelAt = 0, wheelSum = 0;
box.addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
  e.preventDefault();
  if (e.timeStamp - wheelAt < 650) return;
  wheelSum += e.deltaX;
  if (Math.abs(wheelSum) > 60) { const d = wheelSum < 0 ? 1 : -1; wheelSum = 0; wheelAt = e.timeStamp; step(d); }
}, { passive: false });

/* ---------- الأدوات ---------- */
let barTimer;
export function bars(on, auto = 0) {
  clearTimeout(barTimer);
  root.classList.toggle('bare', !on);
  for (const b of [$('.rbar'), $('.rfoot')]) b.inert = !on;
  if (on && auto) barTimer = setTimeout(() => { if (!$('#dlg').open) bars(false); }, auto);
}
const barsOn = () => !root.classList.contains('bare');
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
  btn.setAttribute('aria-pressed', read); btn.classList.toggle('on', read);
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
  const pg = $('#r-pages');
  pg.setAttribute('aria-label', spread ? 'عرض صفحة واحدة' : 'عرض صفحتين'); pg.title = pg.getAttribute('aria-label');
  pg.querySelector('use').setAttribute('href', spread ? '#i-one' : '#i-two');
  const dark = document.documentElement.dataset.theme === 'dark', b = $('#r-theme');
  b.setAttribute('aria-label', dark ? 'الوضع النهاري' : 'الوضع الليلي'); b.title = b.getAttribute('aria-label');
  b.querySelector('use').setAttribute('href', dark ? '#i-sun' : '#i-moon');
  $('#r-prev').disabled = cur === 0; $('#r-next').disabled = cur === count - 1;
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
  if (flip) return; // زمن الحركة ليس وقوفًا على الصفحة
  elapsed += dt;
  if (!posDone && elapsed > 3) { posDone = true; const p = currentPages(); if (!p.includes(S.pos?.page)) setPos(p[0]); }
}, 250);

/* ---------- التنقل ---------- */
const remember = () => { try { sessionStorage.setItem('page', page); } catch { /* غير متاح */ } };
// وصل القارئ إلى عرض مجاور بالتقليب
function settle(i) {
  if (i === cur) return;
  const read = i === cur + 1 && turned(cur);
  cur = i; page = pagesOf(i)[0]; remember();
  if (read) setPos(page); // القارئ انتقل إليها قراءةً، فهي موضعه الآن
  window_(i); chrome(); resetTimer(); onTurn();
}
export function goPage(p, smooth = false) {
  page = Math.min(TOTAL_PAGES, Math.max(1, p)); remember();
  if (!active || !count) return;
  finish();
  const i = slideOf(page);
  if (smooth && Math.abs(i - cur) === 1) { turnTo(i); return; }
  if (i !== cur) { cur = i; resetTimer(); }
  window_(i); chrome();
}
export function goAyah(a, flash = true) {
  goPage(K.pageOf(a));
  if (flash) { pulse = a; showPulse(); }
}
function showPulse() {
  const el = slides.get(cur);
  if (pulse === null || !active || !el) return;
  const els = $$(`[data-a="${pulse}"]`, el);
  els.forEach((e) => { e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); });
  if (els[0]) { reveal(els[0], el.firstChild); pulse = null; }
}
// تمرير رأسي داخل الصفحة فقط إن كانت أطول من الشاشة
function reveal(e, el) {
  const a = e.getBoundingClientRect(), b = el.getBoundingClientRect();
  if (a.top < b.top + 60 || a.bottom > b.bottom - 60) el.scrollTop += a.top - b.top - b.height / 3;
}

function paint(scope = box) {
  for (const e of $$('.a.sel', scope)) if (+e.dataset.a !== selected) e.classList.remove('sel');
  if (selected !== null) for (const e of $$(`[data-a="${selected}"]`, scope)) e.classList.add('sel');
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
  const was = active;
  root.hidden = false; active = true; last = performance.now();
  layout(); repaint(); resetTimer(); showPulse(); wake(true); K.loadTafsir().catch(() => {});
  if (!was) {
    bars(true, 3500);
    if (!S.settings.hint) { set('hint', true); toast('اضغط على رقم الصفحة أو هامشها لإظهار الأدوات'); }
  }
}
export function repaint() { chrome(); paintStop(); ribbons(); }
export function leave() {
  finish();
  // لا صفحة بعد الأخيرة تُصفح إليها، فتُحسب عند الخروج منها
  if (active && count && cur === count - 1) turned(cur);
  active = false; root.hidden = true; clearTimeout(barTimer); wake(false);
}
export function setPage(p) { page = p; }
export function refresh() { laid = ''; layout(); }

export function setup(handlers) {
  onAyah = handlers.ayah; onTurn = () => { if (barsOn()) bars(false); handlers.turn(); };
  box.addEventListener('click', (e) => {
    if (swallow) { swallow = false; return; } // نهاية سحب لا ضغطة
    const m = e.target.closest('[data-mark]'), a = e.target.closest('.a');
    if (m) markPage(+m.dataset.mark);
    else if (a) onAyah(+a.dataset.a);
    else if (!onAyah(null)) bars(!barsOn());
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
  $('#r-next').onclick = () => step(1);
  $('#r-prev').onclick = () => step(-1);
  // استعمال الأدوات يبقيها ظاهرة
  for (const b of [$('.rbar'), $('.rfoot')]) for (const ev of ['pointerdown', 'focusin']) b.addEventListener(ev, () => clearTimeout(barTimer));
  $('#r-read').onclick = () => {
    const ps = currentPages();
    if (ps.every(isRead)) { unmarkRead(ps); skip = true; } else { complete(ps); skip = false; }
    chrome();
  };
  $('#r-theme').onclick = () => { theme.toggle(); chrome(); };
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
