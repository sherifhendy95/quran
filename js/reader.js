// عارض المصحف: صفحات كتاب، ورقة تنثني مع الإصبع، وعدّ القراءة
import * as K from './quran.js';
import * as G from './pages.js';
import { S, set, isRead, markRead, unmarkRead, setPos, wird, isPageMarked, togglePageMark, isStop, setStop } from './store.js';
import { $, $$, esc, toast, theme } from './ui.js';

const box = $('#slides'), root = $('#reader');
const { ar, PAGE_EM, TOTAL_PAGES } = K;
const BIG_TWO = 700, TIGHT = .07; // تقريب الكلمات بوحدة em
let spread = false, fits = false, big = false, cur = 0, page = 1, active = false, pulse = null, lit = null;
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
  return `<div class="ln sura" role="heading" aria-level="2"><svg aria-hidden="true"><use href="#frame"/></svg><b>سُورَةُ ${Q.surahs[s].name}</b></div>`;
}
const basmalaHTML = s => (s === 0 || s === 8 ? '' : `<div class="ln bsm"><span>${K.basmala()}</span></div>`);
// الصفحة برسم المصحف المطبوع، سطرًا بسطر. مواضع الآيات فوق الرسم للضغط والتظليل
function printedHTML(p) {
  const { Q } = K, html = G.rows(p).map(({ surah, basmala, parts, art }) => {
    if (surah !== undefined) return `<div class="ln sura" role="heading" aria-level="2" aria-label="سورة ${Q.surahs[surah].name}"><svg aria-hidden="true"><use href="#frame"/></svg>${art}</div>`;
    if (basmala) return `<div class="ln" role="img" aria-label="${K.basmala()}">${art}</div>`;
    return `<div class="ln">${parts.map(({ a, start, left, width }) => `<span class="a${isStop(a) ? ' stop' : ''}" data-a="${a}" style="left:${left}%;width:${width}%"${start ? ` tabindex="0" role="button" aria-label="${esc(`${K.ayahText(a)}. ${K.ayahRef(a)}`)}، عرض التفسير"` : ' aria-hidden="true"'}></span>`).join('')}${art}</div>`;
  }).join('');
  return `<article class="pg print${p < 3 ? ' open' : ''}" data-p="${p}" aria-label="صفحة ${ar(p)}">${html}</article>`;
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
  if (!big && G.ready(p)) return printedHTML(p);
  const { Q } = K;
  const from = Q.pages[p - 1], to = Q.pages[p] ?? Q.words.length;
  const startsAt = new Map(Q.surahFirst.map((a, s) => [Q.ayahs[a], s]));
  let html = '';
  if (big) {
    let w = from;
    while (w < to) {
      if (startsAt.has(w)) html += headerHTML(startsAt.get(w)) + basmalaHTML(startsAt.get(w));
      let e = to;
      for (const s of startsAt.keys()) if (s > w && s < e) e = s;
      html += `<p class="flow">${segments(w, e).html}</p>`;
      w = e;
    }
  } else {
    for (let i = K.floorIndex(Q.lines, from); i < Q.lines.length && Q.lines[i] < to; i++) {
      const w = Q.lines[i], e = Q.lines[i + 1] ?? Q.words.length, seg = segments(w, e);
      const raw = Q.widths[i] / 100, wide = raw - seg.gaps * TIGHT;
      if (startsAt.has(w)) html += headerHTML(startsAt.get(w)) + basmalaHTML(startsAt.get(w));
      const lastOfSurah = e === Q.words.length || startsAt.has(e);
      if (p < 3 || raw < 9.5 || (lastOfSurah && raw < 11)) html += `<div class="ln"><div class="c">${seg.html}</div></div>`;
      else html += `<div class="ln"><div class="j" style="--w:${wide.toFixed(3)}">${seg.html}</div></div>`;
    }
  }
  return `<article class="pg${p < 3 && !big ? ' open' : ''}${!big && G.coming(p) ? ' hold' : ''}" data-p="${p}" aria-label="صفحة ${ar(p)}">${html}</article>`;
}

// ورقة كاملة: رأس فيه السورة والجزء والعلامة، والنص، وذيل فيه رقم الصفحة. الصفحات الفردية يمين الكتاب
function leafHTML(p) {
  const { Q } = K, right = p % 2 === 1;
  const names = K.surahsOn(p).map(s => Q.surahs[s].name), on = isPageMarked(p);
  const title = names.length > 2 ? `${names[0]} – ${names.at(-1)}` : names.join('، ');
  const mark = `<button class="ribbon" type="button" data-mark="${p}" aria-pressed="${on}" aria-label="علامة على صفحة ${ar(p)}"><svg viewBox="0 0 20 34"><path d="M3 0H17V31L10 24.500 3 31z"/></svg></button>`;
  const name = `<button class="lname" type="button" data-index="surahs" aria-label="سورة ${title}، افتح الفهرس">${title}</button>`, juz = `<button class="ljuz" type="button" data-index="juz" aria-label="الجزء ${ar(K.juzOfPage(p))}، افتح فهرس الأجزاء">الجزء ${ar(K.juzOfPage(p))}</button>`;
  const q = K.quarterOn(p);
  const mid = `<span class="lmid"><button class="lhome" type="button" aria-label="صفحة الأدوات" title="صفحة الأدوات"><svg aria-hidden="true"><use href="#i-day"/></svg></button><button class="ltools" type="button" aria-label="إظهار شريط القراءة" title="إظهار شريط القراءة"><svg aria-hidden="true"><use href="#i-dots"/></svg></button></span>`;
  // سُمك حافة الورق يتبع ما مضى يمينًا وما بقي يسارًا
  const sheets = 1 + Math.round(5 * (right ? p : TOTAL_PAGES - p) / TOTAL_PAGES);
  return `<section class="leaf ${right ? 'r' : 'l'}" style="--n:${sheets}">
    <header>${right ? mark + name + mid + juz : name + mid + juz + mark}</header>${textHTML(p)}
    <footer><span class="lq">${q ?? ''}</span><button class="lno" type="button" data-index="surahs" aria-label="صفحة ${ar(p)}، افتح الفهرس"><svg aria-hidden="true"><use href="#medal"/></svg><b>${ar(p)}</b></button></footer></section>`;
}

// وصل رسم الصفحة أو طال انتظاره: تُرسم من جديد في مكانها، ولا تتبدل أثناء التقليب
let late = new Set();
export function redraw(p) {
  if (!active || big) return;
  if (flip) { late.add(p); return; }
  const list = $$(`.pg[data-p="${p}"]`, box).filter(el => el.classList.contains('print') !== G.ready(p) || el.classList.contains('hold'));
  for (const el of list) el.outerHTML = textHTML(p);
  if (list.length) $(`.slide.on .pg[data-p="${p}"]`, box)?.classList.add('fresh');
  if (list.length && selected !== null) for (const el of slides.values()) paint(el);
  if (list.length) { paintStop(); paintLit(); }
}
const scroller = el => $('.scroll', el);
function slide(i) {
  let el = slides.get(i);
  if (!el) {
    el = document.createElement('div');
    el.className = 'slide'; el.dataset.i = i; el.inert = true;
    el.innerHTML = `<div class="in"><div class="scroll">${pagesOf(i).map(leafHTML).join('')}</div></div>`;
    slides.set(i, el); box.append(el);
    if (selected !== null) paint(el);
    paintLit(el);
  }
  return el;
}
// رسم ما حولنا، والأقرب أولًا. وما تعذّر تحميله يُعاد وحده، وما وصل والقارئ مغلق يُرسم الآن
let again;
const near = i => [i, i + 1, i - 1, i + 2, i + 3, i - 2].filter(k => k >= 0 && k < count).flatMap(pagesOf);
const ask = i => { G.trim(pagesOf(i)[0]); G.want([...pagesOf(i), ...near(i)]); };
function inkUp() {
  if (!active || big) return;
  const list = near(cur); ask(cur);
  for (const el of $$('.pg', box)) { const p = +el.dataset.p; if (el.classList.contains('print') !== G.ready(p)) redraw(p); }
  clearTimeout(again);
  if (list.some(p => !G.ready(p))) again = setTimeout(inkUp, G.pause(list));
}
function window_(i) {
  if (!big) ask(i);
  slide(i); // المجاورتان تُرسمان بعدها في prepare، واحدة في كل مرة
  for (const [k, el] of slides) {
    if (Math.abs(k - i) > 2) { el.remove(); slides.delete(k); } else { el.classList.toggle('on', k === i); el.classList.toggle('up', k === i); el.classList.toggle('far', Math.abs(k - i) > 1); el.inert = k !== i; if (k !== i) scroller(el).scrollTop = 0; }
  }
  clearTimeout(prepTimer); prepTimer = setTimeout(prepare, 90);
  inkUp();
}
function ribbons() {
  for (const b of $$('[data-mark]', box)) b.setAttribute('aria-pressed', isPageMarked(+b.dataset.mark));
}
function markPage(p) {
  const before = S.stop;
  if (togglePageMark(p, K.ayahOnPage(p))) toast(`وُضعت علامة على صفحة ${ar(p)}، تجدها في صفحة الأدوات`);
  else toast(`أُزيلت علامة صفحة ${ar(p)}`, { label: 'تراجع', ms: 5000, run: () => { if (!isPageMarked(p)) togglePageMark(p, K.ayahOnPage(p)); setStop(before); ribbons(); } });
  ribbons(); chrome();
}

/* ---------- المقاسات ---------- */
let laid = '';
function layout() {
  if (!active) return;
  const w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;
  finish(); for (const f of folds.values()) f.el.remove(); folds.clear();
  big = S.settings.view === 'big';
  const roomy = w >= 700 && h >= 600, probe = getComputedStyle($('#probe'));
  // الشريط المتخفي يظهر فوق ذيل الصفحة دون تغيير مقاسها، والثابت يحل محل الذيل
  const bare = autoBar(), mode = S.settings.pages, side2 = w < 900 ? 16 : Math.max(30, w * .026), side1 = w < 600 ? 15 : 36;
  const twoW = (w / 2 - side2 * 2) / PAGE_EM, inset = bare ? parseFloat(probe.paddingBottom) : 0;
  const room = (head, foot, spare) => h - parseFloat(probe.paddingTop) - head - foot - spare;
  let head = roomy ? 32 : 36, foot = (bare ? 42 : 8) + inset, free = room(head, foot, roomy ? 6 : 2), byH = free / 15 / 1.62;
  // الخط الكبير يحتاج شاشة عريضة ليتسع لصفحتين
  fits = w > h * 1.15 && Math.min(byH, twoW) >= 17;
  spread = big ? mode === 'two' && w >= BIG_TWO : mode === 'auto' ? fits : mode === 'two';
  // الشاشة العريضة: الارتفاع هو ما يحد الخط، فالرأس والذيل أضيق ما يمكن. ورقما الصفحتين على جانبي شريط الهوم فلا يحتاجان الارتفاع فوقه
  if (spread && roomy && w > h) { head = 24; foot = bare ? 36 : 4; free = room(head, foot, 2); byH = free / 15 / 1.62; }
  const side = spread ? side2 : side1, byW = spread ? twoW : (w - side * 2) / PAGE_EM;
  let fs = Math.min(byH, byW), lh;
  // الشاشة القصيرة: خط أوضح مع تمرير رأسي بدل تصغير الصفحة كلها
  if ((fs < 15.5 && byW > fs) || h < 420) { fs = Math.min(27, byW); lh = fs * 1.85; }
  else lh = Math.min(free / 15, fs * 2.15);
  // ما زاد من عرض الشاشة يوزَّع بين الكلمات بدل أن يبقى هامشًا
  const pem = Math.max(PAGE_EM, Math.min(17.4, ((spread ? w / 2 : w) - side * 2) / fs));
  const vars = { '--gw': `${Math.min((spread ? w / 2 : w) - side * 2, lh * G.WIDE / 33).toFixed(2)}px`, '--pem': pem.toFixed(3), '--fs': `${(big ? S.settings.big : fs).toFixed(3)}px`, '--lh': `${lh.toFixed(3)}px`, '--side': `${side}px`, '--head': `${head}px`, '--foot': `${foot}px`, '--bw': `${Math.min(720, (spread ? w / 2 : w) - side * 2)}px` };
  for (const k in vars) root.style.setProperty(k, vars[k]);
  root.classList.toggle('slim', head === 24); root.classList.toggle('big', big); root.classList.toggle('two', spread);
  // الصفحة التي تتسع لها الشاشة لا تُمرَّر، فلا يأخذ النظام السحب من التقليب
  root.classList.toggle('fit', !big && lh * 15 <= free + 1);
  for (const [k, v] of [['--d', w + h], ['--w', w], ['--h', h]]) box.style.setProperty(k, `${v}px`);
  const key = `${spread}|${big}`;
  if (laid !== key) { laid = key; box.replaceChildren(); slides = new Map(); folds = new Map(); }
  count = spread ? TOTAL_PAGES / 2 : TOTAL_PAGES;
  cur = slideOf(page);
  window_(cur); chrome();
}

/* ---------- التقليب ---------- */
// الورقة تنثني من حيث أمسكها الإصبع، وحافتها تلازمه. الصفحة الحالية تبقى مكانها، ويُرسم فوقها:
// cn الصفحة التي تنكشف، وcf ظهر الورقة المنثني، وبينهما ظل الانثناء.
// القص بإطارات تدور مع خط الثني، فلا يتغير أثناء الحركة إلا transform وopacity، ولا يُعاد رسم النص.
let flip = null, folds = new Map(), prepTimer;
const css = m => `matrix(${m.map(v => +v.toFixed(5)).join(',')})`;
const mul = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const inv = ([a, b, c, d, e, f]) => [d, -b, -c, a, c * f - d * e, b * e - a * f]; // دوران وإزاحة فقط
const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

// طبقات التقليب إلى كل جهة تُجهّز مسبقًا تحت العرض الحالي
function foldTo(dir) {
  const i = cur + dir;
  if (i < 0 || i >= count) return null;
  // في الصفحة الواحدة تتحرك الصفحات المرسومة نفسها، فلا نسخ، والطبقة ورق خالٍ وظل يصلحان لكل تقليب
  const key = spread ? `${i}|${dir}` : 'one';
  let f = folds.get(key);
  if (!f) {
    const el = document.createElement('div'), leaf = n => scroller(slide(i)).children[n].cloneNode(true);
    el.className = `fold${spread ? '' : ' one'}`; el.inert = true; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `${spread ? '<div class="cut cn"><div class="in"><div class="sheetp"></div></div></div>' : ''}<i class="crease"></i><div class="cut cf"><div class="in"><div class="sheetp verso"></div></div></div>`;
    const cn = $('.cn', el), crease = $('.crease', el), cf = $('.cf', el), verso = $('.verso', el), shine = document.createElement('i');
    // في الصفحتين: ظهر الورقة هو الصفحة المجاورة، وموضعه حيث ستستقر. وفي الصفحة الواحدة ظهرها ورق خالٍ
    if (spread) { const page = $('.sheetp', cn); page.dataset.at = dir > 0 ? 'l' : 'r'; verso.dataset.at = dir > 0 ? 'r' : 'l'; page.append(leaf(dir > 0 ? 1 : 0)); verso.append(leaf(dir > 0 ? 0 : 1)); } else verso.dataset.at = 'off';
    shine.className = 'shine'; verso.append(shine);
    f = { el, cn, crease, cf, shine, inN: cn?.firstChild, inF: cf.firstChild };
    folds.set(key, f); box.append(el);
  }
  return f;
}
function prepare() {
  clearTimeout(prepTimer);
  if (!active) return;
  // الرسم أثناء اللمس أو التقليب يقطع الحركة، فينتظر. والصفحتان المجاورتان لا تُرسمان في لحظة واحدة
  const k = [cur + 1, cur - 1].find(n => n >= 0 && n < count && !slides.has(n));
  if (flip || drag || k !== undefined) {
    if (!flip && !drag) slide(k);
    prepTimer = setTimeout(prepare, 90); return;
  }
  const keep = new Set([1, -1].map(foldTo));
  for (const [k, f] of folds) if (!keep.has(f)) { f.el.remove(); folds.delete(k); }
}
// y: ارتفاع موضع الإمساك
function begin(dir, y) {
  const to = cur + dir;
  if (flip || to < 0 || to >= count) return null;
  const el = { ...foldTo(dir) }, W = box.clientWidth, H = box.clientHeight, L = spread ? W / 2 : W;
  const back = !spread && dir < 0; // الصفحة السابقة تعود من جهة الكعب فوق الحالية
  if (!spread) { slide(to); el.cn = slide(back ? to : cur); el.inN = el.cn.firstChild; el.cn.classList.add('top'); if (!back) slide(to).classList.add('under'); } // الورقة التي تنثني
  G.hush();
  flip = { ...el, dir, to, W, H, L, back, S: L, s: spread ? dir : 1, y0: y, y, u: back ? -L : L, goal: null, raf: 0, timer: 0 };
  el.el.classList.add('moving'); root.classList.add('turning');
  draw(flip.u, y);
  return flip;
}
// u: بُعد حافة الورقة عن الكعب، من L وهي مبسوطة إلى ‎-L وقد انقلبت. وy ارتفاع الإصبع
function draw(u, y) {
  const f = flip, { L, H, S, s } = f;
  f.u = u = Math.max(-L, Math.min(L, u)); f.y = y;
  const t = (L - u) / (2 * L), mid = (u + L) / 2;
  // الإمساك من أسفل يثني الركن السفلي أولًا، ومن أعلى الركن العلوي، وحركة الإصبع رأسيًا تزيد الميل أو تنقصه
  const lean = (.46 * (2 * f.y0 / H - 1) + .9 * (f.y0 - y) / H) * Math.sin(Math.PI * t) ** .8;
  // خط الثني لا يتجاوز الكعب، فالورقة مثبتة فيه
  const tan = Math.max(-mid / Math.max(1, y), Math.min(mid / Math.max(1, H - y), Math.tan(Math.max(-.7, Math.min(.7, lean)))));
  const cos = 1 / Math.hypot(1, tan), nx = -s * cos, ny = tan * cos, mx = S - s * mid, my = y + (L - u) / 2 * tan;
  const out = [nx, ny, -ny, nx, mx, my], keep = [-nx, -ny, ny, -nx, mx, my]; // إطاران على خط الثني: خارجه، وجهة الكعب
  const k = 2 * nx * nx - 1, m = 2 * nx * ny, dot = 2 * (mx * nx + my * ny);
  const turned = [k, m, -m, k, -k * 2 * S + dot * nx, -m * 2 * S + dot * ny]; // انعكاس حول الكعب ثم حول خط الثني
  const cn = spread ? out : keep; // في الصفحتين ما ينكشف، وفي الواحدة ما بقي من الورقة جهة الكعب
  f.cn.style.transform = css(cn); f.inN.style.transform = css(inv(cn));
  const edge = mul(keep, [1, 0, 0, 1, -1, 0]); // بكسل فوق خط الثني حتى لا يظهر بينهما خط فاتح
  f.cf.style.transform = css(edge); f.inF.style.transform = css(mul(inv(edge), turned));
  const roll = Math.min(1, .25 + 1.5 * Math.min(t, 1 - t)), on = Math.min(1, t * 9), off = Math.min(1, (1 - t) * 7);
  const tall = (f.W + f.H) / 32; // الظلان صورتان قصيرتان تُمدّان بطول الورقة
  const left = spread ? (f.dir > 0 ? S : 0) : S;
  f.shine.style.transform = css(mul([1, 0, 0, 1, -left, 0], mul(inv(turned), mul(edge, [roll, 0, 0, tall, 0, 0]))));
  f.shine.style.opacity = off;
  f.crease.style.transform = css(mul(out, [roll, 0, 0, tall, 0, 0])); f.crease.style.opacity = on * off;
}
function clear() {
  const f = flip; if (!f) return;
  cancelAnimationFrame(f.raf); clearTimeout(f.timer); flip = null;
  if (late.size) { const list = late; late = new Set(); setTimeout(() => list.forEach(redraw)); }
  f.el.classList.remove('moving'); f.cn.classList.remove('top'); slides.get(f.to)?.classList.remove('under'); root.classList.remove('turning');
  for (const e of [f.cn, f.inN, f.cf, f.inF, f.shine, f.crease]) e.style.transform = e.style.opacity = '';
}
// يكمل الحركة بعد الإفلات أو النقر. النقر يبدأ بهدوء وينتهي بهدوء، والإفلات يكمل سرعة الإصبع
function glide(goal, v = null) {
  const f = flip, u0 = f.u, y0 = f.y, u1 = (goal === 1) === f.back ? f.L : -f.L, far = Math.abs(u1 - u0) / (2 * f.L);
  const ms = Math.max(260, (spread ? 950 : f.W < 600 ? 620 : 800) * (v === null ? far : far ** .7) / (1 + Math.min(2, Math.abs(v ?? 0)) * .25));
  let start = null;
  f.goal = goal;
  const tick = (now) => {
    if (flip !== f) return;
    start ??= now;
    const x = Math.min(1, (now - start) / ms), e = v === null ? smooth(x) : 1 - (1 - x) ** 2.6;
    if (x === 1) { finish(); return; }
    draw(u0 + (u1 - u0) * e, v === null ? y0 - f.H * .1 * Math.sin(Math.PI * e) : y0);
    f.raf = requestAnimationFrame(tick);
  };
  f.raf = requestAnimationFrame(tick);
  f.timer = setTimeout(finish, ms + 500); // إن توقف الرسم لأن الصفحة في الخلفية
}
// ينهي أي تقليب جارٍ فورًا، قبل تقليب جديد أو تغيير مقاس
function finish() { const f = flip; if (!f) return; const done = f.goal === 1, to = f.to; clear(); if (done) settle(to); }
const step = d => { finish(); turnTo(cur + d); };
function turnTo(i) {
  finish();
  if (i === cur || i < 0 || i >= count) return;
  if (calm() || Math.abs(i - cur) !== 1) { settle(i); return; }
  begin(i - cur, box.clientHeight * .82); glide(1);
}
// الإمساك من وسط الصفحة: الحافة تلحق بالإصبع مع أول السحب ثم تلازمه
function follow(e) {
  const f = flip, r = drag.r, u = f.s * (f.S - (e.clientX - r.left)), rest = f.back ? -f.L : f.L;
  const near = Math.max(50, Math.min(f.W * .3, Math.abs(rest - f.s * (f.S - (drag.x - r.left))) * .55));
  const w = smooth((e.clientX - drag.x) * drag.dir / near);
  draw(rest + (u - rest) * w, Math.max(0, Math.min(f.H, e.clientY - r.top)));
}

/* ---------- السحب ---------- */
let drag = null, swallow = false;
box.addEventListener('pointerdown', (e) => {
  if (drag && !e.isPrimary) { drag.multi = true; return; } // إصبعان: تكبير لا تقليب
  swallow = false; G.hush();
  if (flip?.goal === 1) finish();
  if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
  if (drag?.on) finish(); // لمسة سابقة لم يصل خبر نهايتها، فلا تعطّل ما بعدها
  drag = { id: e.pointerId, x0: e.clientX, x: e.clientX, y: e.clientY, on: false, lx: e.clientX, lt: e.timeStamp, v: 0 };
});
box.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.on) {
    // الصفحة التي لا تُمرَّر تقبل السحب المائل، فالإبهام يرسم قوسًا
    if (root.classList.contains('fit')) { if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * .5) return; } else if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
    if (Math.abs(dx) < 10) return;
    finish();
    drag.on = true; swallow = true; drag.dir = dx > 0 ? 1 : -1; drag.x = e.clientX; // السحب لليمين يفتح الصفحة التالية
    try { box.setPointerCapture(e.pointerId); } catch { /* انتهى اللمس */ }
    drag.r = box.getBoundingClientRect(); drag.flat = calm(); drag.f = drag.flat ? null : begin(drag.dir, e.clientY - drag.r.top);
    return;
  }
  const dt = Math.max(1, e.timeStamp - drag.lt);
  drag.v = .6 * ((e.clientX - drag.lx) / dt) + .4 * drag.v; drag.lx = e.clientX; drag.lt = e.timeStamp;
  if (drag.f && drag.f === flip) follow(e);
});
const drop = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (!d.on) return;
  const dx = ((e.type === 'pointerup' ? e.clientX : d.lx) - d.x) * d.dir, v = d.v * d.dir, edge = Math.min(d.x0, innerWidth - d.x0) < 24;
  // قد يقطع النظام اللمس والصفحة في منتصفها، فيُحكم عليها كالإفلات. إلا من حافة الشاشة فهي إيماءة الرجوع
  const go = !d.multi && (e.type === 'pointerup' || !edge) && (v > .25 || (dx > box.clientWidth * .22 && v > -.15));
  if (d.f && flip === d.f) glide(go ? 1 : 0, v);
  else if (d.flat && go) step(d.dir);
};
addEventListener('pointerup', drop); addEventListener('pointercancel', drop); // على النافذة، فقد يُستبدل ما تحت الإصبع أثناء اللمس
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
// الشريط يختفي بعد ثلاث ثوانٍ بلا استعمال، ويظهر بالضغط على النقاط أو على هامش الصفحة. ومن الإعدادات يُجعل ثابتًا
const bar = $('#r-tools'), autoBar = () => S.settings.bar !== 'fixed';
let idle, hover = false;
const shown = () => root.classList.contains('show');
function rest() {
  clearTimeout(idle);
  if (autoBar() && shown()) idle = setTimeout(() => { if (dragging || hover || bar.querySelector(':focus-visible')) rest(); else showBar(false); }, 3000);
}
function showBar(on) { root.classList.toggle('show', on); bar.inert = autoBar() && !on; rest(); }
export function chrome() {
  if (!active) return;
  const ps = currentPages();
  $('#r-no').innerHTML = `<i>صفحة </i>${ps.map(ar).join(' و')}`;
  $('#r-page').setAttribute('aria-label', `صفحة ${ps.map(ar).join(' و')}، افتح الفهرس`);
  scrub(ps);
  const read = ps.every(isRead), btn = $('#r-read');
  btn.setAttribute('aria-pressed', read); btn.classList.toggle('on', read);
  $('#r-readlabel').textContent = read ? 'مقروءة' : 'قرأتها'; btn.title = $('#r-readlabel').textContent;
  const w = wird(); let t = K.quarterLabel(ps.at(-1));
  if (w?.free && !w.khatmaDone) t = w.done.length ? `قرأت اليوم ${ar(w.done.length)}` : t;
  else if (w && !w.khatmaDone) {
    const left = w.pages.length - w.done.length;
    t = left ? `بقي ${ar(left)} من الورد` : 'تم ورد اليوم';
  }
  $('#r-sub').textContent = t;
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
  unlight();
  const read = i === cur + 1 && turned(cur);
  cur = i; page = pagesOf(i)[0]; remember();
  if (read) setPos(page); // القارئ انتقل إليها قراءةً، فهي موضعه الآن
  window_(i); chrome(); resetTimer(); onTurn();
}
export function goPage(p, smooth = false) {
  page = Math.min(TOTAL_PAGES, Math.max(1, p)); remember();
  unlight();
  if (!active || !count) return;
  finish();
  const i = slideOf(page);
  if (smooth && Math.abs(i - cur) === 1) { turnTo(i); return; }
  if (i !== cur) { cur = i; resetTimer(); }
  window_(i); chrome();
}
// keep: تظليل خفيف يبقى على الآية حتى يقلب القارئ الصفحة أو يضغط عليها. وبدونه ومضة قصيرة
export function goAyah(a, keep = false) {
  goPage(K.pageOf(a));
  if (keep) { lit = a; paintLit(); }
  pulse = a; showPulse();
}
function paintLit(scope = box) {
  if (lit !== null) for (const e of $$(`[data-a="${lit}"]`, scope)) e.classList.add('lit');
}
function unlight() {
  if (lit === null) return;
  lit = null; for (const e of $$('.a.lit', box)) e.classList.remove('lit');
}
function showPulse() {
  const el = slides.get(cur);
  if (pulse === null || !active || !el) return;
  const els = $$(`[data-a="${pulse}"]`, el);
  if (pulse !== lit) els.forEach((e) => { e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); });
  if (els[0]) { reveal(els[0], scroller(el)); pulse = null; }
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
document.addEventListener('visibilitychange', () => { if (active) { wake(!document.hidden); chrome(); if (!document.hidden) inkUp(); } });
addEventListener('online', inkUp);

export function enter(quiet = false) {
  root.hidden = false; active = true; last = performance.now();
  root.classList.toggle('bare', autoBar()); showBar(!quiet);
  layout(); repaint(); resetTimer(); showPulse(); wake(true); K.loadTafsir().catch(() => {});
}
export function repaint() { chrome(); paintStop(); ribbons(); }
export function leave(browsing = false) {
  finish();
  // لا صفحة بعد الأخيرة تُصفح إليها، فتُحسب عند الخروج منها
  if (!browsing && active && count && cur === count - 1) turned(cur);
  active = false; unlight(); root.hidden = true; clearTimeout(idle); wake(false);
}
export function setPage(p) { page = p; }
export function refresh() { laid = ''; layout(); }

export function setup(handlers) {
  onAyah = handlers.ayah; onTurn = handlers.turn;
  box.addEventListener('click', (e) => {
    if (swallow) { swallow = false; return; } // نهاية سحب لا ضغطة
    if (!e.target.closest('.leaf > header')) unlight();
    const m = e.target.closest('[data-mark]'), a = e.target.closest('.a');
    const x = e.target.closest('[data-index]');
    if (m) markPage(+m.dataset.mark);
    else if (x) handlers.index(x.dataset.index);
    else if (a) onAyah(+a.dataset.a);
    else if (e.target.closest('.lhome')) location.hash = '#/';
    else if (e.target.closest('.ltools')) { if (autoBar()) showBar(!shown()); }
    else if (!onAyah(null) && autoBar()) showBar(!shown());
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
  $('#r-hide').onclick = () => showBar(false);
  // كل استعمال للشريط يبدأ العد من جديد
  for (const ev of ['pointerdown', 'click', 'input', 'change', 'keydown', 'focusin']) bar.addEventListener(ev, rest);
  bar.addEventListener('pointerenter', (e) => { hover = e.pointerType === 'mouse'; });
  bar.addEventListener('pointerleave', () => { hover = false; rest(); });
  $('#r-read').onclick = () => {
    const ps = currentPages();
    if (ps.every(isRead)) { unmarkRead(ps); skip = true; } else { complete(ps); skip = false; }
    chrome();
  };
  $('#r-theme').onclick = () => { theme.toggle(); chrome(); };
  $('#r-pages').onclick = () => {
    const keep = currentPages().includes(S.pos?.page) ? S.pos.page : currentPages()[0];
    if (big && box.clientWidth < BIG_TWO) set('view', 'mushaf'); // لا تتسع الشاشة لصفحتين بخط كبير
    // العودة إلى ما يناسب الجهاز تعيد الإعداد إلى «حسب الجهاز»، فلا يثبت العرض بعد تدوير الشاشة
    const two = !spread, own = S.settings.view !== 'big' && fits;
    set('pages', two === own ? 'auto' : two ? 'two' : 'one'); page = keep; layout(); resetTimer();
    if (spread && box.clientWidth < 600) toast('أدر الهاتف بالعرض لتكبر الصفحتان');
  };
  $('#r-view').onclick = handlers.view;
  $('#r-page').onclick = () => handlers.index('surahs');
  let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(layout, 60); }).observe(box);
}
