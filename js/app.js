import * as G from './pages.js';
import * as K from './quran.js';
import { S, onChange, renewKhatma, closeKhatma, cancelKhatma, wird, today, toggleMark, togglePageMark, set, exportJSON, importJSON, saveFailed } from './store.js';
import { addDays, streak, outline, petals, TOTAL } from './wird.js';
import { goalAyah, pendingStop } from './summary.js';
import * as L from './link.js';
import * as R from './reader.js';
import * as T from './sheet.js';
import { dailyICS } from './remind.js';
import { khatmaPage, defaultName, planName, parse, fmt, dateText, count, pagesN, daysN } from './khatma.js';
import { $, $$, esc, toast, theme, dialog, download, hideToast } from './ui.js';

const { ar } = K, view = $('#view');
const nameOnPage = p => K.Q.surahs[K.surahOf(K.firstAyahOn(p))].name;

function openPage(p) { R.goPage(p); go('#/m'); }
function openAyah(a, keep = false) { go('#/m'); R.goAyah(a, keep); }
function go(h) { if (location.hash === h) route(); else location.hash = h; }

/* ================= الأدوات ================= */
function home() {
  if (S.khatma?.repeat) renewKhatma(S.khatma.name?.startsWith('الختمة - ') ? defaultName() : null);
  const w = wird(), pos = S.pos, now = new Date();
  let hijri = ''; try { hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', { day: 'numeric', month: 'long', year: 'numeric' }).format(now); } catch { /* غير مدعوم */ }
  const stop = S.stop, at = stop ? stop.a ?? K.ayahOnPage(stop.p) : null, page = pos?.page ?? 1;
  const card = stop
    ? { top: stop.kind === 'stop' ? 'توقفت هنا، تابع القراءة' : 'علامتك، تابع القراءة', name: K.Q.surahs[K.surahOf(at)].name, where: placeText(at) }
    : { top: pos ? 'تابع القراءة' : 'ابدأ القراءة', name: nameOnPage(page), where: `صفحة ${ar(page)}، الحزب ${ar(K.hizbOfPage(page))}` };
  const elsewhere = stop && pos && pos.page !== stop.p ? pos.page : null;
  view.innerHTML = `<div class="home">
    <header class="top"><div><h1>${fmt(now, { weekday: 'long' })}</h1><p>${hijri}</p></div>
      <button class="ib" type="button" id="h-theme" aria-label="تبديل الوضع الليلي والنهاري"><svg><use href="#i-moon"/></svg></button></header>
    <button class="resume" type="button" id="h-resume">
      <span class="r1">${card.top}</span><b>سُورَةُ ${card.name}</b><span class="r2">${card.where}</span></button>
    ${elsewhere ? `<button class="last" type="button" data-page="${elsewhere}">آخر صفحة فتحتها: ${nameOnPage(elsewhere)}، صفحة ${ar(elsewhere)}</button>` : ''}
    <a class="adh" href="#/adhkar"><svg><use href="#i-beads"/></svg><span><b>الأذكار</b><small>الصباح والمساء والصلاة والنوم والسفر</small></span><svg><use href="#i-left"/></svg></a>
    ${w ? wirdHTML(w) : startHTML}
    ${w ? khatmaHTML(w) : ''}
    ${marksHTML()}
    ${daysHTML()}
  </div>`;
  $('#h-theme').onclick = () => theme.toggle();
  $('#h-resume').onclick = () => (stop ? openAyah(at, true) : openPage(page));
  for (const b of $$('[data-ayah]', view)) b.onclick = () => openAyah(+b.dataset.ayah, Boolean(b.closest('.pmarks')));
  for (const b of $$('[data-page]', view)) b.onclick = () => openPage(+b.dataset.page);
  const edit = $('#h-plan'); if (edit) edit.onclick = () => go('#/k');
  const again = $('#h-again'); if (again) again.onclick = () => { closeKhatma(); home(); };
  for (const g of $$('.shamsa [data-day]', view)) {
    const show = () => { $('#h-day').textContent = g.getAttribute('aria-label'); for (const x of $$('.shamsa .sel', view)) x.classList.remove('sel'); g.classList.add('sel'); };
    g.onclick = show; g.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); } };
  }
}
const startHTML = `<section class="newk"><svg><use href="#i-stand"/></svg><div><h2>اجعل لك وردًا يوميًا</h2><p>اختر مدة الختمة، ويقسم التطبيق المصحف على أيامك ويتابع ما قرأت.</p></div><a class="btn" href="#/k">أضف ختمة جديدة</a></section>`;
const placeText = a => `الآية ${ar(K.numberOf(a))}، الحزب ${ar(K.hizbOfAyah(a))}، صفحة ${ar(K.pageOf(a))}`;

function marksHTML() {
  const all = [...S.pageMarks.map(m => ({ a: K.ayahOnPage(m.p), t: m.t })), ...S.marks].sort((x, y) => y.t - x.t);
  if (!all.length) return '';
  return `<section class="pmarks"><h2>علاماتك</h2><ul class="rows">${all.slice(0, 4).map(m => `<li><button type="button" class="row" data-ayah="${m.a}"><svg class="pm"><use href="#i-mark"/></svg><b class="q">${K.Q.surahs[K.surahOf(m.a)].name}</b><span class="meta">${placeText(m.a)}</span></button></li>`).join('')}</ul>${all.length > 4 ? '<a class="more" href="#/i/marks">كل العلامات</a>' : ''}</section>`;
}

const rangesText = r => r.map(([a, b]) => (a === b ? `صفحة ${ar(a)}` : `صفحات ${ar(a)}–${ar(b)}`)).join('، ');
// لماذا هذا العدد اليوم؟
function planWhy(w) {
  const { plan } = S.khatma;
  if (plan.mode === 'pages') return `خطتك ${planName(plan)}.`;
  if (plan.cut) {
    if (w.daysLeft < 1) return `انتهت مدة خطتك (${planName(plan)})، وبقي ${pagesN(w.remaining)}. لك كل يوم القسم التالي منها.`;
    return `خطتك ${planName(plan)}${w.early ? '' : ` (اليوم ${ar(plan.days - w.daysLeft + 1)} منها)`}. وما يفوتك يُضاف إلى ورد اليوم التالي.`;
  }
  if (w.daysLeft < 1) return `انتهت مدة خطتك (${planName(plan)})، وبقي ${pagesN(w.remaining)}.`;
  if (w.early) return `خطتك ${planName(plan)}. الباقي ${pagesN(w.open)}، أي ${pagesN(w.target)} في اليوم. وما تقرؤه قبل البداية يُحسب من الختمة.`;
  return `خطتك ${planName(plan)} (اليوم ${ar(plan.days - w.daysLeft + 1)} منها). الباقي ${pagesN(w.open)} على ${daysN(w.daysLeft)}، أي ${pagesN(w.target)} في اليوم.`;
}
const spanRow = (word, p, a) => `<li><button type="button" class="row" data-ayah="${a}"><span class="w">${word}</span><b>صفحة ${ar(p)}</b><span class="meta"><span class="q">سُورَةُ ${K.Q.surahs[K.surahOf(a)].name}</span>، الآية ${ar(K.numberOf(a))}</span></button></li>`;
function wirdHTML(w) {
  if (w.khatmaDone) return `<section class="wird done"><h2>أتممت الختمة</h2><p>قرأت المصحف كاملًا، تقبّل الله منك وجعله حجة لك.</p><button class="btn" id="h-again" type="button">ابدأ ختمة جديدة</button></section>`;
  if (w.free) {
    const a = goalAyah(w);
    return `<section class="wird"><h2>ختمتك</h2><p>${w.done.length ? `قرأت اليوم ${pagesN(w.done.length)}` : 'اقرأ على مهلك'}، وبقي ${pagesN(w.remaining)}.</p>
      <button class="btn next-wird" type="button" data-ayah="${a}"><b>${w.readCount ? 'تابع الختمة' : 'ابدأ الختمة'}</b><span>سورة ${K.Q.surahs[K.surahOf(a)].name}، ${placeText(a)}</span></button>
      <p class="why">ختمتك بلا موعد، وتتابع من حيث توقفت. <button type="button" class="more" id="h-plan">عدّل الختمة أو موضعك</button></p></section>`;
  }
  const left = w.pages.length - w.done.length;
  const here = pendingStop(), goal = goalAyah(w), { span, skip, apart } = outline(w, S.khatma);
  return `<section class="wird${w.complete ? ' done' : ''}">
    ${S.khatma.again && w.early ? '<p class="again">أتممت ختمتك، تقبّل الله منك وجعله حجة لك. وهذه ختمتك التالية بالخطة نفسها.</p>' : ''}
    <h2>${w.complete ? 'أتممت ورد اليوم' : w.early ? `تبدأ ختمتك يوم ${dateText(S.khatma.start)}` : 'ورد اليوم'}</h2>
    <p>${w.complete ? `${pagesN(w.pages.length)}، تقبّل الله منك` : w.done.length ? `${pagesN(w.pages.length)}، بقي منها ${ar(left)}` : pagesN(w.pages.length)}</p>
    ${apart.length ? `<p class="gaps">قرأت منه اليوم ${rangesText(apart)}${span.length ? '، والباقي:' : '.'}</p>` : ''}
    ${span.length ? `<ul class="rows span">${spanRow('من', span[0], K.ayahOnPage(span[0]))}${spanRow('إلى', span.at(-1), K.lastAyahOn(span.at(-1)))}</ul>` : ''}
    ${skip.length ? `<p class="gaps">لا يشمل ما قرأته من قبل: ${rangesText(skip)}</p>` : ''}
    <div class="segs" role="progressbar" aria-label="ورد اليوم" aria-valuemin="0" aria-valuemax="${w.pages.length}" aria-valuenow="${w.done.length}">${w.pages.map((p, i) => `<i${i < w.done.length ? ' class="on"' : ''}></i>`).join('')}</div>
    ${w.next ? `<button class="btn next-wird" type="button" data-ayah="${goal}"><b>${w.done.length || here ? 'أكمل الورد' : 'ابدأ الورد'}</b><span>سورة ${K.Q.surahs[K.surahOf(goal)].name}، ${placeText(goal)}</span></button>` : ''}
    <p class="why">${planWhy(w)} <button type="button" class="more" id="h-plan">عدّل الختمة أو موضعك</button></p>
  </section>`;
}

// الختمة كشمسة المصحف: بتلة لكل يوم من الخطة، تمتلئ من المركز بقدر ما قُرئ من ورده
function khatmaHTML(w) {
  const { days, now } = petals(S.khatma, today()), N = days.length, step = 360 / N, byDays = S.khatma.plan.mode === 'days';
  const C = 180, R0 = 74, R1 = 150, o = Math.min(step * .417, 30), q = o * .92, b = o * .72, c = Math.min(o * .6, 9), h = Math.min(step / 2, 45);
  const at = (r, deg) => { const t = (deg - 90) * Math.PI / 180; return `${(C + r * Math.cos(t)).toFixed(1)} ${(C + r * Math.sin(t)).toFixed(1)}`; };
  // الأرقام كلها حتى ٣١ يومًا، ثم على مسافات حتى لا تتزاحم
  const every = N <= 31 ? 1 : N <= 60 ? 5 : N <= 120 ? 10 : N <= 300 ? 25 : 50;
  const label = i => i === 1 || i === now || (i % every === 0 && (every === 1 || (N - i + 1) * step >= 7)) && !(every > 1 && now && i !== now && Math.abs(i - now) * step < 7);
  let clip = '';
  const shapes = days.map(({ size, done }, k) => {
    const i = k + 1, d = k * step;
    // المدد القصيرة بتلاتها عريضة منحنية، والطويلة رفيعة
    const shape = N < 20 ? `M${at(R0, d - c)}C${at(R0 + 26, d - o * 1.3)} ${at(R1 - 16, d - o * 1.22)} ${at(R1, d)}C${at(R1 - 16, d + o * 1.22)} ${at(R0 + 26, d + o * 1.3)} ${at(R0, d + c)}Q${at(R0 - 4, d)} ${at(R0, d - c)}z` : `M${at(R0, d - b)}L${at(R1 - 20, d - o)}Q${at(R1 - 7, d - q)} ${at(R1, d)}Q${at(R1 - 7, d + q)} ${at(R1 - 20, d + o)}L${at(R0, d + b)}Q${at(R0 - 5, d)} ${at(R0, d - b)}z`;
    const some = done > 0 && done < size, [x, y] = at(166, d).split(' ');
    if (some) clip = `<clipPath id="kp"><circle cx="${C}" cy="${C}" r="${(R0 - 3 + (R1 - R0 + 3) * done / size).toFixed(1)}"/></clipPath>`;
    return `<g data-day="${i}"${N <= 31 ? ' tabindex="0"' : ''} role="button" class="${i === now ? 'now' : ''}" aria-label="${dayText(i, days[k], byDays)}">
      <path class="hit" d="M${at(R0 - 6, d - h)}L${at(176, d - h)}L${at(176, d + h)}L${at(R0 - 6, d + h)}z"/><path class="petal" d="${shape}"/>
      ${done ? `<path class="full" d="${shape}"${some ? ' clip-path="url(#kp)"' : ''}/>` : ''}${label(i) ? `<text x="${x}" y="${(+y + 3.8).toFixed(1)}">${ar(i)}</text>` : ''}</g>`;
  }).join('');
  const pct = w.readCount / TOTAL * 100, share = `${w.readCount ? ar(pct < 1 ? 1 : Math.floor(pct)) : ar(0)}٪`;
  const ofDays = N === 1 ? 'من يوم واحد' : N === 2 ? 'من يومين' : `من ${daysN(N)}`;
  const [big, small] = !w.khatmaDone && byDays && now ? [ar(now), ofDays] : [share, `${ar(w.readCount)} من ${ar(TOTAL)}`];
  return `<section class="khatma"><h2>${esc(S.khatma.name ?? 'الختمة')}</h2>
    <p>${w.khatmaDone ? 'امتلأت بتلات ختمتك كلها.' : `قرأت ${pagesN(w.readCount)} من ${ar(TOTAL)} (${share})${w.finish ? `، وعلى هذا المعدل تختم يوم ${dateText(w.finish)}` : ''}.`}</p>
    <svg class="shamsa${N > 120 ? ' many' : ''}" viewBox="0 0 360 360" role="group" aria-label="بتلات الختمة، بتلة لكل ${byDays ? 'يوم' : w.free ? 'جزء من ثلاثين' : 'ورد'}"><defs>${clip}</defs>${shapes}
      <circle class="hub" cx="${C}" cy="${C}" r="60"/>${!w.khatmaDone && byDays && now ? `<text class="of" x="${C}" y="${C - 26}">اليوم</text>` : ''}<text class="pct" x="${C}" y="${C + 11}">${big}</text><text class="of" x="${C}" y="${C + 33}">${small}</text></svg>
    <p class="day" id="h-day" aria-live="polite">${byDays ? 'كل بتلة يوم من خطتك' : w.free ? 'كل بتلة جزء من ثلاثين' : 'كل بتلة ورد يوم'}، تمتلئ كلما قرأت. اضغط أي بتلة لترى ${w.free ? 'صفحاتها' : 'وردها'}.</p></section>`;
}
function dayText(i, { size, done }, byDays) {
  const name = byDays ? `اليوم ${ar(i)}، ${dateText(addDays(S.khatma.start, i - 1))}` : S.khatma.plan.mode === 'free' ? `${ar(i)} من ٣٠` : `الورد ${ar(i)}`;
  return `${name}: ${size ? pagesN(size) : 'لا صفحات'}${!size ? '' : done === size ? '، اكتمل' : done ? `، قرأت منها ${ar(done)}` : ''}`;
}

function daysHTML() {
  const t = today(), n = streak(S.log, t);
  if (!Object.keys(S.log).length) return '';
  const start = addDays(t, -27), out = [];
  for (let i = 0; i < 28; i++) {
    const k = addDays(start, i), l = S.log[k], c = l?.d ? 'full' : l?.r.length ? 'some' : '';
    out.push(`<li class="${c}${k === t ? ' now' : ''}"><span class="sr">${dateText(k)}: ${l?.r.length ? pagesN(l.r.length) : 'لا قراءة'}${l?.d ? '، تم الورد' : ''}</span><span aria-hidden="true">${ar(parse(k).getDate())}</span></li>`);
  }
  return `<section class="days"><h2>آخر أربعة أسابيع</h2><p>${n ? `أتممت الورد ${count(n, 'يومًا واحدًا', 'يومين متتاليين', 'أيام متتالية', 'يومًا متتاليًا')}.` : 'أتمم ورد اليوم لتبدأ سلسلة جديدة.'}${S.finished.length ? ` ختمت المصحف ${count(S.finished.length, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')} هنا.` : ''}</p><ol>${out.join('')}</ol></section>`;
}

/* ================= الفهرس والبحث ================= */
let query = '';
function indexView(tab = 'surahs') {
  view.innerHTML = `<div class="index">${over ? '<header class="ihead"><h1>الفهرس</h1><button class="ib" id="i-close" type="button" aria-label="إغلاق الفهرس والعودة إلى المصحف" title="إغلاق"><svg><use href="#i-x"/></svg></button></header>' : '<h1 class="sr">الفهرس</h1>'}
    <label class="search"><svg><use href="#i-search"/></svg><input id="q" type="search" placeholder="كلمة من آية، أو سورة، أو رقم صفحة" autocomplete="off" enterkeyhint="search" value="${esc(query)}" aria-label="ابحث في القرآن"></label>
    <div id="i-main"></div></div>`;
  const input = $('#q'); let t;
  if (over) $('#i-close').onclick = () => go('#/m');
  input.oninput = () => { query = input.value; clearTimeout(t); t = setTimeout(paint, 160); };
  const main = $('#i-main');
  function paint() { if (query.trim()) results(main); else tabs(main, tab); }
  main.onclick = (e) => {
    const x = e.target.closest('[data-page],[data-ayah],[data-del],[data-delp]'); if (!x) return;
    if (x.dataset.del) { toggleMark(+x.dataset.del); paint(); toast('أُزيلت العلامة'); return; }
    if (x.dataset.delp) { togglePageMark(+x.dataset.delp); paint(); toast('أُزيلت العلامة'); return; }
    if (x.dataset.ayah) openAyah(+x.dataset.ayah, tab === 'marks' && !query.trim()); else openPage(+x.dataset.page);
  };
  paint();
}
// موضع القارئ في الفهرس حين يفتحه من المصحف
const here = (tab, i) => (over && (tab === 'juz' ? K.juzOfPage(R.currentPages()[0]) - 1 : K.surahsOn(R.currentPages()[0])[0]) === i ? ' class="here"' : '');
function surahRow(i) {
  const s = K.Q.surahs[i];
  return `<li${here('surahs', i)}><button type="button" class="row" data-ayah="${s.first}"><span class="no">${ar(i + 1)}</span><b class="q">${s.name}</b><span class="meta">${s.makki ? 'مكية' : 'مدنية'}، ${count(s.count, 'آية', 'آيتان', 'آيات', 'آية')}</span><span class="pg-no">${ar(K.pageOf(s.first))}</span></button></li>`;
}
function tabs(main, tab) {
  const { Q } = K, t = (id, n) => `<a href="#/i/${id}"${tab === id ? ' aria-current="page"' : ''}>${n}</a>`;
  let body = '';
  if (tab === 'surahs') body = `<ul class="rows two">${Q.surahs.map((s, i) => surahRow(i)).join('')}</ul>`;
  if (tab === 'juz') {
    body = `<ul class="juz">${Array.from({ length: 30 }, (_, j) => {
      const q = Q.quarters.slice(j * 8, j * 8 + 8);
      return `<li${here('juz', j)}><button type="button" class="jh" data-ayah="${q[0]}"><b>الجزء ${ar(j + 1)}</b><span class="q">${Q.words.slice(Q.ayahs[q[0]], Math.min(K.wordEnd(q[0]), Q.ayahs[q[0]] + 4)).join(' ').replace('۞ ', '')}</span><span class="pg-no">${ar(K.pageOf(q[0]))}</span></button>
        <div class="qs">${[0, 1].map(h => `<div><button type="button" data-ayah="${q[h * 4]}">الحزب ${ar(j * 2 + h + 1)}</button>${['ربع', 'نصف', 'ثلاثة أرباع'].map((n, k) => `<button type="button" data-ayah="${q[h * 4 + k + 1]}">${n}</button>`).join('')}</div>`).join('')}</div></li>`;
    }).join('')}</ul>`;
  }
  if (tab === 'marks') {
    const del = (k, v, label) => `<button type="button" class="ib" data-${k}="${v}" aria-label="إزالة علامة ${esc(label)}"><svg><use href="#i-x"/></svg></button>`;
    const pageRows = S.pageMarks.map(m => `<li class="mk"><button type="button" class="row" data-page="${m.p}"><svg class="pm"><use href="#i-mark"/></svg><b class="q">${nameOnPage(m.p)}</b><span class="meta">صفحة ${ar(m.p)}، الجزء ${ar(K.juzOfPage(m.p))}</span></button>${del('delp', m.p, `صفحة ${ar(m.p)}`)}</li>`).join('');
    body = S.marks.length || pageRows ? `<ul class="rows">${pageRows}${S.marks.map(m => `<li class="mk"><button type="button" class="row" data-ayah="${m.a}"><span class="mt"><span class="q">${K.ayahText(m.a)}</span><span class="meta">${K.ayahRef(m.a)}، صفحة ${ar(K.pageOf(m.a))}</span></span></button>${del('del', m.a, K.ayahRef(m.a))}</li>`).join('')}</ul>`
      : '<p class="empty">لا علامات بعد. ضع علامة على صفحة من الشريط أعلى المصحف، أو اضغط على آية ثم اختر «علامة».</p>';
  }
  main.innerHTML = `<nav class="tabs" aria-label="أقسام الفهرس">${t('surahs', 'السور')}${t('juz', 'الأجزاء والأحزاب')}${t('marks', 'العلامات')}</nav>${body}`;
}
function results(main) {
  const { Q } = K, r = K.search(query);
  const jump = r.jump?.ayah !== undefined ? `<button type="button" class="btn" data-ayah="${r.jump.ayah}">افتح ${K.ayahRef(r.jump.ayah)}</button>`
    : r.jump?.page ? `<button type="button" class="btn" data-page="${r.jump.page}">افتح صفحة ${ar(r.jump.page)}</button>` : '';
  const hits = r.hits.map((h) => {
    const s = Q.ayahs[h.ayah]; let out = '';
    for (let w = s; w < K.wordEnd(h.ayah); w++) out += `${h.words.has(w) ? `<mark>${Q.words[w]}</mark>` : Q.words[w]} `;
    return `<li><button type="button" class="row" data-ayah="${h.ayah}"><span class="mt"><span class="q">${out}</span><span class="meta">${K.ayahRef(h.ayah)}، صفحة ${ar(K.pageOf(h.ayah))}</span></span></button></li>`;
  }).join('');
  const none = !jump && !r.surahs.length && !r.total;
  main.innerHTML = `${jump}${r.surahs.length ? `<ul class="rows two">${r.surahs.map(surahRow).join('')}</ul>` : ''}
    ${r.total ? `<p class="muted" role="status">${count(r.total, 'آية واحدة', 'آيتان', 'آيات', 'آية')}${r.total > r.hits.length ? `، المعروض أول ${ar(r.hits.length)}` : ''}</p><ul class="rows">${hits}</ul>` : ''}
    ${none ? `<p class="empty">لا نتائج لـ «${esc(query.trim())}». جرّب كلمة أقصر، أو اكتبها بالإملاء المعتاد دون تشكيل.</p>` : ''}`;
}

/* ================= الإعدادات ================= */
let installEvent = null;
const choice = (name, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, n]) => `<label><input type="radio" name="${name}" value="${v}"${String(S.settings[name]) === String(v) ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div>`;
async function settings() {
  const s = S.settings, w = wird();
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  view.innerHTML = `<div class="settings"><h1>الإعدادات</h1>
    <section><h2>القراءة</h2>
      <div class="opt"><span>المظهر</span>${choice('theme', [['light', 'نهاري'], ['dark', 'ليلي'], ['auto', 'حسب الجهاز']])}</div>
      <div class="opt"><span>الألوان</span>${choice('look', [['gold', 'ذهبي'], ['white', 'أبيض'], ['sage', 'أخضر']])}</div>
      <div class="opt"><span>تقليب الصفحات</span>${choice('turn', [['slide', 'متحرك'], ['none', 'بلا حركة']])}</div>
      <div class="opt"><span>شريط القراءة</span>${choice('bar', [['auto', 'يختفي بعد ٣ ثوانٍ'], ['fixed', 'ثابت']])}</div>
      <div class="opt"><span>عرض الصفحة</span>${choice('view', [['mushaf', 'كالمصحف'], ['big', 'خط كبير']])}</div>
      <div class="opt"><span>عدد الصفحات المعروضة</span>${choice('pages', [['auto', 'حسب الجهاز'], ['one', 'صفحة'], ['two', 'صفحتان']])}</div>
      <label class="opt"><span>حجم الخط الكبير</span><input type="range" name="big" min="24" max="52" step="2" value="${s.big}"></label>
      <p class="sample q" id="s-big">${K.basmala()}</p>
      <label class="opt"><span>حجم خط التفسير</span><input type="range" name="tafsir" min="15" max="28" value="${s.tafsir}"></label>
      <p class="sample naskh" id="s-taf">أبتدئ قراءة القرآن باسم الله مستعينًا به</p>
      <label class="opt"><span>إبقاء الشاشة مضاءة أثناء القراءة</span><input type="checkbox" name="awake"${s.awake ? ' checked' : ''}></label></section>
    <section><h2>الورد والمتابعة</h2>
      <div class="opt"><span>متى تُحسب الصفحة مقروءة؟</span>${choice('count', [['turn', 'عند صفحها'], ['manual', 'يدويًا']])}</div>
      <p class="muted">الصفحة التي تقف عليها لا تُحسب حتى تنتقل منها إلى التالية. ويمكنك دائمًا وضع علامة القراءة أو إزالتها من شريط القراءة.</p>
      ${w ? `<div class="opt"><span>الخطة: ${planName(S.khatma.plan)}</span><button class="btn quiet" type="button" id="s-plan">عدّل الخطة</button></div>
      <div class="opt"><span>إلغاء الختمة الحالية</span><button class="btn quiet danger" type="button" id="s-reset">ألغِ الختمة</button></div>` : '<div class="opt"><span>لم تبدأ ختمة بعد</span><a class="btn quiet" href="#/k">أضف ختمة</a></div>'}
      <div class="opt"><label for="s-time">تذكير يومي عبر تقويم جهازك</label><span class="pair"><input type="time" id="s-time" value="${s.reminder}"><button class="btn quiet" type="button" id="s-ics">أضف للتقويم</button></span></div></section>
    <section><h2>الاستخدام دون إنترنت</h2>
      <p id="s-off" role="status">يُفحص…</p>
      <div id="s-all"></div>
      ${standalone ? '<p class="muted">التطبيق مثبّت على هذا الجهاز.</p>' : installEvent ? '<button class="btn" type="button" id="s-install">ثبّت التطبيق</button>'
      : `<p class="muted">${ios ? 'للتثبيت على الآيفون: افتح الصفحة في Safari، اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية».' : 'للتثبيت: افتح قائمة المتصفح واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'}</p>`}</section>
    <section id="s-link"></section>
    <section><h2>نسخة احتياطية</h2><p class="muted">ختمتك وعلاماتك محفوظة على هذا الجهاز. احفظ نسخة منها، أو انقلها إلى جهاز آخر.</p>
      <div class="acts"><button class="btn quiet" type="button" id="s-exp">احفظ نسخة</button><button class="btn quiet" type="button" id="s-imp">استعد نسخة</button><input type="file" id="s-file" accept="application/json,.json" hidden></div></section>
    <section><h2>المصادر</h2><p class="muted">نص المصحف وخطه: مجمع الملك فهد لطباعة المصحف الشريف، برواية حفص عن عاصم، بترقيم مصحف المدينة وصفحاته. رسم الصفحات كالمصحف المطبوع: النسخة الرقمية التي أتاحها المجمع من مصحف المدينة، طبعة ١٤٤١هـ، بتحويل مشروع Quran.ws إلى رسم متجهات. معاني الكلمات: الميسر في غريب القرآن الكريم. التفسير: التفسير الميسر، إعداد نخبة من العلماء. والكتابان من إصدار المجمع نفسه. التلاوة: الشيخ محمود خليل الحصري، من موقع EveryAyah. هذا التطبيق عمل مستقل وليس من إصدار المجمع.</p></section></div>`;
  const root = $('.settings', view);
  const sample = () => { $('#s-big').style.fontSize = `${S.settings.big}px`; T.applyFont(); }; sample();
  root.oninput = (e) => {
    const { name, type, value, checked } = e.target; if (!(name in S.settings)) return;
    set(name, type === 'checkbox' ? checked : type === 'range' ? +value : value);
    if (name === 'theme' || name === 'look') theme.apply(); sample();
  };
  $('#s-time').onchange = e => set('reminder', e.target.value || '20:00');
  $('#s-ics').onclick = () => { download('wird.ics', 'text/calendar', dailyICS(S.settings.reminder)); toast('افتح الملف لإضافة التذكير إلى تقويمك'); };
  const plan = $('#s-plan'); if (plan) plan.onclick = () => go('#/k');
  const reset = $('#s-reset'); if (reset) reset.onclick = () => dialog('<h2>إلغاء الختمة الحالية؟</h2><p>تُمسح الصفحات المقروءة في هذه الختمة. علاماتك وسجل أيامك يبقيان.</p><div class="acts"><button class="btn danger" type="button" id="d-ok">ألغِ الختمة</button><button class="btn quiet" type="button" data-close>إبقاء الختمة</button></div>', (d) => { $('#d-ok').onclick = () => { cancelKhatma(); d.close(); toast('أُلغيت الختمة'); settings(); }; });
  const inst = $('#s-install'); if (inst) inst.onclick = async () => { installEvent.prompt(); await installEvent.userChoice; installEvent = null; settings(); };
  $('#s-exp').onclick = () => download(`mushaf-${today()}.json`, 'application/json', exportJSON());
  $('#s-imp').onclick = () => $('#s-file').click();
  $('#s-file').onchange = async (e) => { try { importJSON(await e.target.files[0].text()); theme.apply(); toast('استُعيدت النسخة'); settings(); } catch { toast('الملف ليس نسخة احتياطية من هذا التطبيق'); } };
  linkSection();
  saveSection();
  const off = $('#s-off'), ready = await offlineReady();
  if (off.isConnected) off.textContent = ready ? 'المصحف والتفسير محفوظان على جهازك، ويعملان دون إنترنت.' : 'لم يكتمل حفظ المصحف على جهازك بعد. أبقِ الصفحة مفتوحة مع اتصال بالإنترنت.';
}
// الربط بملف Google Sheet
function linkSection() {
  const box = $('#s-link'); if (!box) return;
  const i = L.info(), errors = { key: 'الرابط لم يعد صالحًا. انسخه من جديد من تبويب «الربط».', offline: 'لا يوجد اتصال. ستُرسل التغييرات حين يعود.', error: 'تعذّر الوصول إلى الملف. ستُعاد المحاولة تلقائيًا.' };
  const when = i.at ? new Intl.DateTimeFormat('ar-u-nu-arab', { dateStyle: 'medium', timeStyle: 'short' }).format(i.at) : '';
  box.innerHTML = `<h2>الربط التلقائي</h2>${L.linked()
    ? `<p role="status">${i.busy ? 'تجري المزامنة…' : errors[i.status] ?? `مربوط. آخر مزامنة ${when}.`}</p>
      <p class="muted">تقدّمك يُكتب في ملف Google Sheet الخاص بك، ويصل إلى أجهزتك المربوطة به.</p>
      <div class="acts"><button class="btn quiet" type="button" id="l-now"${i.busy ? ' disabled' : ''}>زامن الآن</button><button class="btn quiet danger" type="button" id="l-off">افصل هذا الجهاز</button></div>`
    : `<p class="muted">يكتب التطبيق موضع توقفك ووردك في ملف Google Sheet تملكه، فيقرؤه Claude، وتتزامن أجهزتك. الصق رابط الربط من تبويب «الربط» في الملف.</p>
      <form id="l-form" class="linkform"><input id="l-url" type="url" dir="ltr" autocomplete="off" required aria-label="رابط الربط" placeholder="https://script.google.com/…"><button class="btn">اربط</button></form>`}`;
  const form = $('#l-form'), now = $('#l-now'), off = $('#l-off');
  if (form) form.onsubmit = async (e) => {
    e.preventDefault(); const b = $('button', form); b.disabled = true; b.textContent = 'يُربط…';
    const err = await connect($('#l-url').value);
    if (!err) linkSection(); else if (b.isConnected) { b.disabled = false; b.textContent = 'اربط'; }
  };
  if (now) now.onclick = () => L.sync();
  if (off) off.onclick = () => { L.disconnect(); toast('فُصل هذا الجهاز، وبياناته باقية عليه'); };
}
async function connect(url) {
  const err = await L.connect(url);
  toast(err ? { format: 'هذا ليس رابط الربط. انسخه كاملًا من تبويب «الربط».', key: 'المفتاح في الرابط غير صحيح.', offline: 'لا يوجد اتصال بالإنترنت.' }[err] ?? 'تعذّر الوصول إلى الملف. تأكد من نشر السكربت.' : 'تم الربط، تقدّمك يُحفظ في ملفك الآن');
  return err;
}
// زر «اربط هذا الجهاز» في الملف يفتح #/link/…، ولا يُربط شيء قبل تأكيد القارئ
function offerLink(url) {
  if (!L.validLink(url)) { toast('رابط الربط غير مكتمل. افتحه من تبويب «الربط» في ملفك.'); return; }
  if (L.isLinkedTo(url)) { toast('هذا الجهاز مربوط بهذا الملف بالفعل'); L.sync(); return; }
  dialog(`<h2>${L.linked() ? 'تغيير الملف المربوط؟' : 'ربط هذا الجهاز؟'}</h2><p>سيُحفظ تقدّمك في ملف Google Sheet الذي جاء منه هذا الرابط، ويُدمج مع تقدّم أجهزتك الأخرى. تابع فقط إن كان الملف ملفك.</p>
    <div class="acts"><button class="btn" type="button" id="l-yes">اربط هذا الجهاز</button><button class="btn quiet" type="button" data-close>إلغاء</button></div>`, (d) => {
    $('#l-yes', d).onclick = async (e) => { e.target.disabled = true; e.target.textContent = 'يُربط…'; await connect(url); d.close(); linkSection(); };
  });
}
// صفحات المصحف تنزل وحدها، وهنا يرى القارئ أين وصلت
function saveSection() {
  const el = $('#s-all'); if (!el) return;
  const { n, all, full, off, waiting, saver } = G.status();
  if (off) { el.innerHTML = '<p class="muted">هذا المتصفح قديم، فتظهر الصفحات بخط المصحف بدل رسمها المطبوع. حدّث النظام لتظهر كالمصحف.</p>'; return; }
  el.innerHTML = all ? '<p>المصحف كله محفوظ على هذا الجهاز كما طُبع، ولا يحتاج إنترنت.</p>'
    : `<p>${full ? 'مساحة الجهاز لا تكفي لبقية الصفحات. أفرغ مساحة ثم افتح التطبيق من جديد.' : saver ? 'توفير البيانات مفعّل في متصفحك، فلا تُحفظ إلا الصفحات التي تفتحها.' : waiting ? 'توقف تنزيل صفحات المصحف لانقطاع الاتصال، ويكمل وحده حين يعود.' : 'تنزل صفحات المصحف إلى جهازك وحدها.'} <span class="muted">المحفوظ ${ar(n)} من ${ar(604)}</span></p><progress max="604" value="${n}" aria-label="ما نزل من صفحات المصحف"></progress>`;
}
async function offlineReady() {
  try { return Boolean(navigator.serviceWorker?.controller && await caches.match('data/tafsir.json') && await caches.match('data/quran.json') && await caches.match('data/words.json')); } catch { return false; }
}
/* ================= الأذكار ================= */
// تطبيق مستقل على الموقع نفسه، يُفتح داخل المصحف. حافظه يحفظه على الجهاز، وتقدّمه منفصل عن بيانات المصحف
const ADHKAR = new URL('../adhkar/', document.baseURI).href;
const keepAdhkar = () => navigator.serviceWorker?.register(`${ADHKAR}sw.js`, { scope: ADHKAR }).catch(() => { /* يُحفظ في مرة تالية */ });
function adhkar() {
  view.innerHTML = `<iframe class="adhkar" src="${ADHKAR}" title="الأذكار"></iframe>`;
  const f = $('iframe', view);
  f.onload = () => {
    let root = null; try { root = f.contentDocument?.getElementById('menu') && f.contentDocument.documentElement; } catch { /* صفحة خطأ من المتصفح */ }
    if (root) { if (S.settings.theme !== 'auto') root.dataset.theme = S.settings.theme; return; }
    if (!f.isConnected) return;
    view.innerHTML = '<div class="fail"><h1>لم تُفتح الأذكار</h1><p>تحتاج إلى الإنترنت أول مرة فقط، ثم تعمل دونه. تحقق من اتصالك ثم أعد المحاولة.</p><button class="btn" type="button" id="z-retry">إعادة المحاولة</button></div>';
    $('#z-retry').onclick = adhkar;
  };
}

/* ================= التنقل ================= */
let over = false; // الفهرس مفتوح فوق المصحف، وإغلاقه يعيد إلى الصفحة نفسها
let shown = '', back = '#/';
function route() {
  const [, name = '', arg = ''] = location.hash.split('/');
  T.hide(); hideToast(); if ($('#dlg').open) $('#dlg').close();
  // روابط مباشرة: #/p/293 أو #/a/2:255
  if (name === 'p' && +arg >= 1 && +arg <= 604) { R.setPage(+arg); history.replaceState(null, '', '#/m'); route(); return; }
  if (name === 'a') {
    const j = K.search(decodeURIComponent(arg)).jump;
    history.replaceState(null, '', '#/m'); if (j?.ayah !== undefined) { route(); R.goAyah(j.ayah); return; }
    route(); return;
  }
  if (name === 'link') {
    let url = ''; try { url = decodeURIComponent(location.hash.slice(7)); } catch { /* رابط تالف */ }
    history.replaceState(null, '', '#/s'); route(); offerLink(url); return; // لا يبقى المفتاح في العنوان
  }
  const key = ['m', 'i', 's', 'adhkar', 'k'].includes(name) ? name : 'home';
  for (const a of $$('[data-nav]')) { if (a.dataset.nav === (key === 'adhkar' || key === 'k' ? 'home' : key)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  document.body.dataset.view = key; theme.apply();
  view.hidden = key === 'm';
  if (key === 'm') { R.enter(over); over = false; delete document.body.dataset.over; shown = key; return; }
  if (key === 'k' && shown !== 'k') back = shown === 's' ? '#/s' : '#/';
  over = key === 'i' && (over || shown === 'm');
  document.body.toggleAttribute('data-over', over);
  R.leave(over);
  if (key === 'home') home(); if (key === 'i') { if (arg) query = ''; indexView(['surahs', 'juz', 'marks'].includes(arg) ? arg : 'surahs'); } if (key === 's') settings(); if (key === 'adhkar') adhkar(); if (key === 'k') khatmaPage(view, () => go(back));
  if (shown && shown !== key) { scrollTo(0, 0); view.focus({ preventScroll: true }); }
  if (over) $('.here', view)?.scrollIntoView({ block: 'center' });
  shown = key;
}

/* ================= العمل دون إنترنت ================= */
async function worker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const had = Boolean(navigator.serviceWorker.controller);
    const reg = await navigator.serviceWorker.register('sw.js');
    const offer = w => toast('يتوفر تحديث للتطبيق', { label: 'حدّث الآن', run: () => w.postMessage('update') });
    if (reg.waiting && had) reg.waiting.postMessage('update'); // تحديث نزل في مرة سابقة: يُطبّق عند الفتح
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
        if (w.state === 'activated' && !had) toast('المصحف جاهز للقراءة دون إنترنت');
      });
    });
    let reloaded = false, mine = had; // أول تشغيل يتسلمه الحافظ دون إعادة فتح
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!mine) { mine = true; return; } if (!reloaded) { reloaded = true; location.reload(); } });
    navigator.storage?.persist?.();
  } catch { /* يبقى التطبيق يعمل بالإنترنت */ }
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; if (shown === 's') settings(); });

async function start() {
  theme.apply(); T.applyFont();
  try { await Promise.all([K.load(), G.init(p => R.redraw(p))]); } catch {
    view.innerHTML = '<div class="fail"><h1>لم يُحمّل المصحف</h1><p>تحقق من اتصالك بالإنترنت ثم أعد المحاولة. بعد أول تحميل يعمل التطبيق دون إنترنت.</p><button class="btn" type="button" id="retry">إعادة المحاولة</button></div>';
    $('#retry').onclick = () => location.reload(); return;
  }
  let p = S.pos?.page ?? 1; try { p = +sessionStorage.getItem('page') || p; } catch { /* غير متاح */ }
  R.setPage(p);
  R.setup({
    ayah: (a) => { const open = T.isOpen(); if (a === null) T.close(); else T.open(a); return open; },
    turn: () => { const a = T.currentAyah(); if (a !== null && !R.currentPages().includes(K.pageOf(a))) T.close(); },
    view: () => { set('view', S.settings.view === 'big' ? 'mushaf' : 'big'); R.refresh(); },
    index: tab => go(`#/i/${tab}`),
  });
  onChange(() => { if (saveFailed()) toast('تعذّر الحفظ على هذا الجهاز، وقد تفقد متابعة الورد'); });
  addEventListener('hashchange', route);
  L.onSync((changed) => {
    if (shown === 's' && !$('#l-url')?.value) linkSection();
    if (!changed) return;
    if (shown === 'home') home(); else if (shown === 'm') R.repaint();
  });
  let day = today();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== day) { day = today(); if (shown === 'home') home(); } });
  route(); worker();
  G.watch(saveSection); setTimeout(G.keepAll, 2500); setTimeout(keepAdhkar, 4000);
  const back = L.start();
  if (back) { toast(`أُعيدت إلى ختمتك ${pagesN(back)} قرأتها قبل ربط هذا الجهاز`); if (shown === 'home') home(); else if (shown === 'm') R.repaint(); }
}
start();
