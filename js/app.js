import * as K from './quran.js';
import { S, onChange, startKhatma, changePlan, closeKhatma, wird, today, toggleMark, togglePageMark, set, exportJSON, importJSON, saveFailed } from './store.js';
import { addDays, streak, TOTAL } from './wird.js';
import * as R from './reader.js';
import * as T from './sheet.js';
import { $, $$, esc, toast, theme, dialog, download, hideToast } from './ui.js';

const { ar } = K, view = $('#view');
const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const fmt = (d, o) => new Intl.DateTimeFormat('ar-u-nu-arab', o).format(d);
const dateText = k => fmt(parse(k), { day: 'numeric', month: 'long', year: 'numeric' });
// تمييز العدد: ٣ صفحات، ١١ صفحة
function count(n, one, two, few, many) {
  if (n === 1) return one; if (n === 2) return two;
  const r = n % 100; return `${ar(n)} ${r >= 3 && r <= 10 ? few : many}`;
}
const pagesN = n => count(n, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة');
const daysN = n => count(n, 'يوم واحد', 'يومان', 'أيام', 'يومًا');
const range = p => (p.length === 1 ? `صفحة ${ar(p[0])}` : `من صفحة ${ar(p[0])} إلى ${ar(p.at(-1))}`);
const nameOnPage = p => K.Q.surahs[K.surahOf(K.firstAyahOn(p))].name;

function openPage(p) { R.goPage(p); go('#/m'); }
function openAyah(a) { go('#/m'); R.goAyah(a); }
function go(h) { if (location.hash === h) route(); else location.hash = h; }

/* ================= اليوم ================= */
function home() {
  const w = wird(), pos = S.pos, now = new Date();
  let hijri = ''; try { hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', { day: 'numeric', month: 'long', year: 'numeric' }).format(now); } catch { /* غير مدعوم */ }
  const page = pos?.page ?? 1;
  const where = pos?.ayah != null ? `الآية ${ar(K.numberOf(pos.ayah))}، صفحة ${ar(page)}` : `صفحة ${ar(page)}، الجزء ${ar(K.juzOfPage(page))}`;
  view.innerHTML = `<div class="home">
    <header class="top"><div><h1>${fmt(now, { weekday: 'long' })}</h1><p>${hijri}</p></div>
      <button class="ib" type="button" id="h-theme" aria-label="تبديل الوضع الليلي والنهاري"><svg><use href="#i-moon"/></svg></button></header>
    <button class="resume" type="button" id="h-resume">
      <span class="r1">${pos ? 'تابع القراءة' : 'ابدأ القراءة'}</span>
      <b>سُورَةُ ${pos?.ayah != null ? K.Q.surahs[K.surahOf(pos.ayah)].name : nameOnPage(page)}</b>
      <span class="r2">${where}</span></button>
    ${S.pageMarks.length ? `<section class="pmarks"><h2>علاماتك</h2><div>${S.pageMarks.slice(0, 4).map(m => `<button type="button" data-page="${m.p}"><svg><use href="#i-mark"/></svg>${nameOnPage(m.p)}، صفحة ${ar(m.p)}</button>`).join('')}</div></section>` : ''}
    ${w ? wirdHTML(w) : planForm()}
    ${w ? khatmaHTML(w) : ''}
    ${daysHTML()}
  </div>`;
  $('#h-theme').onclick = () => theme.toggle();
  $('#h-resume').onclick = () => (pos?.ayah != null ? openAyah(pos.ayah) : openPage(page));
  for (const b of $$('[data-page]', view)) b.onclick = () => openPage(+b.dataset.page);
  bindPlan(view, (plan, start) => { startKhatma(plan, start); toast('بدأت الختمة، بالتوفيق'); home(); });
  const again = $('#h-again'); if (again) again.onclick = () => { closeKhatma(); home(); };
  const mos = $('.mosaic', view);
  if (mos) mos.onclick = (e) => { const r = e.target.closest('rect'); if (r?.dataset.p) openPage(+r.dataset.p); };
}

function wirdHTML(w) {
  if (w.khatmaDone) return `<section class="wird done"><h2>أتممت الختمة</h2><p>قرأت المصحف كاملًا، تقبّل الله منك وجعله حجة لك.</p><button class="btn" id="h-again" type="button">ابدأ ختمة جديدة</button></section>`;
  const left = w.pages.length - w.done.length;
  return `<section class="wird${w.complete ? ' done' : ''}">
    <h2>${w.complete ? 'أتممت ورد اليوم' : 'ورد اليوم'}</h2>
    <p>${range(w.pages)}، ${w.complete ? 'تقبّل الله منك' : w.done.length ? `بقي ${pagesN(left)}` : pagesN(w.pages.length)}</p>
    <div class="segs" role="group" aria-label="صفحات الورد">${w.pages.map(p => `<button type="button" data-page="${p}" class="${w.done.includes(p) ? 'on' : ''}" aria-label="صفحة ${ar(p)}${w.done.includes(p) ? '، مقروءة' : ''}">${w.pages.length <= 24 ? ar(p) : ''}</button>`).join('')}</div>
    ${w.next ? `<button class="btn" type="button" data-page="${w.next}">${w.done.length ? 'أكمل الورد' : 'ابدأ الورد'} من صفحة ${ar(w.next)}</button>` : ''}
  </section>`;
}

// الختمة كلوحة: ٣٠ عمودًا للأجزاء، وكل مربع صفحة
function khatmaHTML(w) {
  const wirdSet = new Set(w.pages), cells = [];
  for (let j = 1; j <= 30; j++) {
    const a = K.juzStartPage(j), b = j === 30 ? TOTAL + 1 : K.juzStartPage(j + 1);
    for (let p = a; p < b; p++) {
      const cls = S.khatma.read[p] !== undefined ? 'on' : wirdSet.has(p) ? 'due' : '';
      cells.push(`<rect data-p="${p}" x="${(30 - j) * 10 + 1}" y="${(p - a) * 10 + 1}" width="8" height="8" rx="1.2"${cls ? ` class="${cls}"` : ''}><title>صفحة ${ar(p)}</title></rect>`);
    }
  }
  const pct = w.readCount / TOTAL * 100;
  return `<section class="khatma"><h2>الختمة</h2>
    <p>قرأت ${pagesN(w.readCount)} من ${ar(TOTAL)}${w.readCount ? ` (${ar(pct < 1 ? 1 : Math.floor(pct))}٪)` : ''}. ${w.khatmaDone ? '' : `على هذا المعدل تختم يوم ${dateText(w.finish)}.`}</p>
    <svg class="mosaic" viewBox="0 0 300 232" role="img" aria-label="لوحة الختمة: كل عمود جزء وكل مربع صفحة">${cells.join('')}</svg>
    <p class="key"><span class="k on"></span>مقروءة <span class="k due"></span>ورد اليوم <span class="k"></span>لم تُقرأ</p></section>`;
}

function daysHTML() {
  const t = today(), n = streak(S.log, t);
  if (!Object.keys(S.log).length) return '';
  const start = addDays(t, -27), out = [];
  for (let i = 0; i < 28; i++) {
    const k = addDays(start, i), l = S.log[k], c = l?.d ? 'full' : l?.r.length ? 'some' : '';
    out.push(`<li class="${c}${k === t ? ' now' : ''}"><span class="sr">${dateText(k)}: ${l?.r.length ? pagesN(l.r.length) : 'لا قراءة'}${l?.d ? '، تم الورد' : ''}</span><span aria-hidden="true">${ar(parse(k).getDate())}</span></li>`);
  }
  return `<section class="days"><h2>آخر أربعة أسابيع</h2><p>${n ? `أتممت الورد ${daysN(n)}${n > 1 ? ' متتالية' : ''}.` : 'أتمم ورد اليوم لتبدأ سلسلة جديدة.'}${S.finished.length ? ` ختمت المصحف ${count(S.finished.length, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')} هنا.` : ''}</p><ol>${out.join('')}</ol></section>`;
}

/* نموذج الخطة، في الصفحة الرئيسية وفي نافذة التعديل */
function planForm(edit) {
  const p = S.khatma?.plan ?? { mode: 'days', days: 30 };
  return `<form class="plan" id="plan"><h2>${edit ? 'خطة الورد' : 'اجعل لك وردًا يوميًا'}</h2>
    <fieldset><legend>كيف تحسب وردك؟</legend>
      <label><input type="radio" name="mode" value="days"${p.mode === 'days' ? ' checked' : ''}> أختم في عدد أيام</label>
      <label><input type="radio" name="mode" value="pages"${p.mode === 'pages' ? ' checked' : ''}> عدد صفحات كل يوم</label></fieldset>
    <div class="quick" id="p-quick"></div>
    <label class="num"><span id="p-label"></span><input id="p-n" type="number" inputmode="numeric" min="1" max="604" required value="${p.days ?? p.pages}"></label>
    ${edit ? '' : '<label class="num"><span>أبدأ من صفحة</span><input id="p-start" type="number" inputmode="numeric" min="1" max="604" required value="1"></label>'}
    <p class="muted" id="p-hint" aria-live="polite"></p>
    <div class="acts"><button class="btn">${edit ? 'احفظ الخطة' : 'ابدأ الختمة'}</button>${edit ? '<button class="btn quiet" type="button" data-close>إلغاء</button>' : ''}</div></form>`;
}
function bindPlan(scope, done) {
  const f = $('#plan', scope); if (!f) return;
  const n = $('#p-n', f), start = $('#p-start', f);
  const mode = () => f.mode.value;
  const from = () => (start ? +start.value || 1 : null);
  const unread = () => (start ? TOTAL - from() + 1 : wird().remaining);
  const hint = () => {
    const v = +n.value; if (!v || !unread()) { $('#p-hint', f).textContent = ''; return; }
    $('#p-hint', f).textContent = mode() === 'days'
      ? `وردك ${pagesN(Math.ceil(unread() / v))} في اليوم، وتختم يوم ${dateText(addDays(today(), v - 1))}. إن فاتك يوم وُزّع على الأيام الباقية.`
      : `تختم في ${daysN(Math.ceil(unread() / v))}، يوم ${dateText(addDays(today(), Math.ceil(unread() / v) - 1))}.`;
  };
  const paint = (reset) => {
    const d = mode() === 'days', opts = d ? [7, 15, 30, 60, 90] : [2, 4, 5, 10, 20];
    $('#p-label', f).textContent = d ? 'عدد الأيام' : 'صفحات كل يوم';
    if (reset) n.value = d ? 30 : 10;
    $('#p-quick', f).innerHTML = opts.map(o => `<button type="button" data-n="${o}" aria-pressed="${+n.value === o}">${d ? daysN(o) : pagesN(o)}</button>`).join('');
    hint();
  };
  f.onchange = e => paint(e.target.name === 'mode');
  f.oninput = (e) => { if (e.target.type === 'number') { hint(); for (const b of $$('[data-n]', f)) b.setAttribute('aria-pressed', b.dataset.n === n.value); } };
  $('#p-quick', f).onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) { n.value = b.dataset.n; paint(); } };
  f.onsubmit = (e) => { e.preventDefault(); const v = +n.value; done(mode() === 'days' ? { mode: 'days', days: v } : { mode: 'pages', pages: v }, from()); };
  paint();
}

/* ================= الفهرس والبحث ================= */
let query = '';
function indexView(tab = 'surahs') {
  view.innerHTML = `<div class="index"><h1 class="sr">الفهرس</h1>
    <label class="search"><svg><use href="#i-search"/></svg><input id="q" type="search" placeholder="كلمة من آية، أو سورة، أو رقم صفحة" autocomplete="off" enterkeyhint="search" value="${esc(query)}" aria-label="ابحث في القرآن"></label>
    <div id="i-main"></div></div>`;
  const input = $('#q'); let t;
  input.oninput = () => { query = input.value; clearTimeout(t); t = setTimeout(paint, 160); };
  const main = $('#i-main');
  function paint() { if (query.trim()) results(main); else tabs(main, tab); }
  main.onclick = (e) => {
    const x = e.target.closest('[data-page],[data-ayah],[data-del],[data-delp]'); if (!x) return;
    if (x.dataset.del) { toggleMark(+x.dataset.del); paint(); toast('أُزيلت العلامة'); return; }
    if (x.dataset.delp) { togglePageMark(+x.dataset.delp); paint(); toast('أُزيلت العلامة'); return; }
    if (x.dataset.ayah) openAyah(+x.dataset.ayah); else openPage(+x.dataset.page);
  };
  paint();
}
function surahRow(i) {
  const s = K.Q.surahs[i];
  return `<li><button type="button" class="row" data-ayah="${s.first}"><span class="no">${ar(i + 1)}</span><b class="q">${s.name}</b><span class="meta">${s.makki ? 'مكية' : 'مدنية'}، ${count(s.count, 'آية', 'آيتان', 'آيات', 'آية')}</span><span class="pg-no">${ar(K.pageOf(s.first))}</span></button></li>`;
}
function tabs(main, tab) {
  const { Q } = K, t = (id, n) => `<a href="#/i/${id}"${tab === id ? ' aria-current="page"' : ''}>${n}</a>`;
  let body = '';
  if (tab === 'surahs') body = `<ul class="rows two">${Q.surahs.map((s, i) => surahRow(i)).join('')}</ul>`;
  if (tab === 'juz') {
    body = `<ul class="juz">${Array.from({ length: 30 }, (_, j) => {
      const q = Q.quarters.slice(j * 8, j * 8 + 8);
      return `<li><button type="button" class="jh" data-ayah="${q[0]}"><b>الجزء ${ar(j + 1)}</b><span class="q">${Q.words.slice(Q.ayahs[q[0]], Math.min(K.wordEnd(q[0]), Q.ayahs[q[0]] + 4)).join(' ').replace('۞ ', '')}</span><span class="pg-no">${ar(K.pageOf(q[0]))}</span></button>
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
      <div class="opt"><span>عرض الصفحة</span>${choice('view', [['mushaf', 'كالمصحف'], ['big', 'خط كبير']])}</div>
      <div class="opt"><span>عدد الصفحات المعروضة</span>${choice('pages', [['one', 'صفحة'], ['two', 'صفحتان'], ['auto', 'حسب الشاشة']])}</div>
      <label class="opt"><span>حجم الخط الكبير</span><input type="range" name="big" min="24" max="52" step="2" value="${s.big}"></label>
      <p class="sample q" id="s-big">${K.basmala()}</p>
      <label class="opt"><span>حجم خط التفسير</span><input type="range" name="tafsir" min="15" max="28" value="${s.tafsir}"></label>
      <p class="sample naskh" id="s-taf">أبتدئ قراءة القرآن باسم الله مستعينًا به</p>
      <label class="opt"><span>إبقاء الشاشة مضاءة أثناء القراءة</span><input type="checkbox" name="awake"${s.awake ? ' checked' : ''}></label></section>
    <section><h2>الورد والمتابعة</h2>
      <div class="opt"><span>متى تُحسب الصفحة مقروءة؟</span>${choice('dwell', [[1, 'فور تصفحها'], [20, 'بعد ٢٠ ث'], [40, 'بعد ٤٠ ث'], [0, 'يدويًا']])}</div>
      <p class="muted">يمكنك دائمًا وضع علامة القراءة أو إزالتها من أسفل صفحة المصحف.</p>
      ${w ? `<div class="opt"><span>الخطة: ${S.khatma.plan.mode === 'days' ? `ختمة في ${daysN(S.khatma.plan.days)}` : `${pagesN(S.khatma.plan.pages)} كل يوم`}</span><button class="btn quiet" type="button" id="s-plan">عدّل الخطة</button></div>
      <div class="opt"><span>إلغاء الختمة الحالية</span><button class="btn quiet danger" type="button" id="s-reset">ألغِ الختمة</button></div>` : '<div class="opt"><span>لم تبدأ ختمة بعد</span><a class="btn quiet" href="#/">أنشئ وردًا</a></div>'}
      <div class="opt"><label for="s-time">تذكير يومي عبر تقويم جهازك</label><span class="pair"><input type="time" id="s-time" value="${s.reminder}"><button class="btn quiet" type="button" id="s-ics">أضف للتقويم</button></span></div></section>
    <section><h2>الاستخدام دون إنترنت</h2>
      <p id="s-off" role="status">يُفحص…</p>
      ${standalone ? '<p class="muted">التطبيق مثبّت على هذا الجهاز.</p>' : installEvent ? '<button class="btn" type="button" id="s-install">ثبّت التطبيق</button>'
      : `<p class="muted">${ios ? 'للتثبيت على الآيفون: افتح الصفحة في Safari، اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية».' : 'للتثبيت: افتح قائمة المتصفح واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'}</p>`}</section>
    <section><h2>نسخة احتياطية</h2><p class="muted">ختمتك وعلاماتك محفوظة على هذا الجهاز فقط. احفظ نسخة لتنقلها إلى جهاز آخر.</p>
      <div class="acts"><button class="btn quiet" type="button" id="s-exp">احفظ نسخة</button><button class="btn quiet" type="button" id="s-imp">استعد نسخة</button><input type="file" id="s-file" accept="application/json,.json" hidden></div></section>
    <section><h2>المصادر</h2><p class="muted">نص المصحف وخطه: مجمع الملك فهد لطباعة المصحف الشريف، برواية حفص عن عاصم، بترقيم مصحف المدينة وصفحاته. التفسير: التفسير الميسر، إعداد نخبة من العلماء، الصادر عن المجمع نفسه. هذا التطبيق عمل مستقل وليس من إصدار المجمع.</p></section></div>`;
  const root = $('.settings', view);
  const sample = () => { $('#s-big').style.fontSize = `${S.settings.big}px`; T.applyFont(); }; sample();
  root.oninput = (e) => {
    const { name, type, value, checked } = e.target; if (!(name in S.settings)) return;
    set(name, type === 'checkbox' ? checked : type === 'range' || name === 'dwell' ? +value : value);
    if (name === 'theme') theme.apply(); sample();
  };
  $('#s-time').onchange = e => set('reminder', e.target.value || '20:00');
  $('#s-ics').onclick = reminder;
  const plan = $('#s-plan'); if (plan) plan.onclick = () => dialog(planForm(true), d => bindPlan(d, (p) => { changePlan(p); d.close(); toast('حُفظت الخطة'); settings(); }));
  const reset = $('#s-reset'); if (reset) reset.onclick = () => dialog('<h2>إلغاء الختمة الحالية؟</h2><p>تُمسح الصفحات المقروءة في هذه الختمة. علاماتك وسجل أيامك يبقيان.</p><div class="acts"><button class="btn danger" type="button" id="d-ok">ألغِ الختمة</button><button class="btn quiet" type="button" data-close>إبقاء الختمة</button></div>', (d) => { $('#d-ok').onclick = () => { S.khatma = null; set('dwell', S.settings.dwell); d.close(); toast('أُلغيت الختمة'); settings(); }; });
  const inst = $('#s-install'); if (inst) inst.onclick = async () => { installEvent.prompt(); await installEvent.userChoice; installEvent = null; settings(); };
  $('#s-exp').onclick = () => download(`mushaf-${today()}.json`, 'application/json', exportJSON());
  $('#s-imp').onclick = () => $('#s-file').click();
  $('#s-file').onchange = async (e) => { try { importJSON(await e.target.files[0].text()); theme.apply(); toast('استُعيدت النسخة'); settings(); } catch { toast('الملف ليس نسخة احتياطية من هذا التطبيق'); } };
  const off = $('#s-off'), ready = await offlineReady();
  if (off.isConnected) off.textContent = ready ? 'المصحف والتفسير محفوظان على جهازك، ويعملان دون إنترنت.' : 'لم يكتمل حفظ المصحف على جهازك بعد. أبقِ الصفحة مفتوحة مع اتصال بالإنترنت.';
}
async function offlineReady() {
  try { return Boolean(navigator.serviceWorker?.controller && await caches.match('data/tafsir.json') && await caches.match('data/quran.json')); } catch { return false; }
}
function reminder() {
  const [h, m] = S.settings.reminder.split(':'), d = today().replaceAll('-', '');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  download('wird.ics', 'text/calendar', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//mushaf//wird//AR', 'BEGIN:VEVENT', 'UID:daily-wird@mushaf', `DTSTAMP:${stamp}`,
    `DTSTART:${d}T${h}${m}00`, 'DURATION:PT20M', 'RRULE:FREQ=DAILY', 'SUMMARY:ورد القرآن اليومي', `URL:${location.href.split('#')[0]}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:ورد القرآن اليومي', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n'));
  toast('افتح الملف لإضافة التذكير إلى تقويمك');
}

/* ================= التنقل ================= */
function jumpDialog() {
  const p = R.currentPages()[0];
  dialog(`<form id="jf"><h2>انتقل إلى صفحة أو حزب</h2><label class="num"><span>من ١ إلى ٦٠٤</span><input id="jn" type="number" inputmode="numeric" min="1" max="604" required value="${p}"></label>
 <label class="num"><span>أو الحزب</span><select id="jh">${Array.from({ length: 60 }, (_, i) => `<option value="${i + 1}"${i + 1 === K.hizbOfPage(p) ? ' selected' : ''}>${ar(i + 1)}</option>`).join('')}</select></label>
    <input id="jr" type="range" min="1" max="604" value="${p}" aria-label="الصفحة"><p class="muted" id="jt"></p>
    <div class="acts"><button class="btn">انتقل</button><button class="btn quiet" type="button" data-close>إلغاء</button></div></form>`, (d) => {
    const n = $('#jn'), r = $('#jr'), h = $('#jh'), t = () => { const v = +n.value; if (v >= 1 && v <= 604) h.value = K.hizbOfPage(v); $('#jt').textContent = v >= 1 && v <= 604 ? `سورة ${nameOnPage(v)}، الجزء ${ar(K.juzOfPage(v))}` : ''; };
    n.oninput = () => { r.value = n.value; t(); }; r.oninput = () => { n.value = r.value; t(); }; h.onchange = () => { n.value = r.value = K.pageOf(K.hizbStart(+h.value)); t(); }; t(); n.select();
    $('#jf').onsubmit = (e) => { e.preventDefault(); d.close(); R.goPage(+n.value); };
  });
}

let shown = '';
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
  const key = ['m', 'i', 's'].includes(name) ? name : 'home';
  for (const a of $$('[data-nav]')) { if (a.dataset.nav === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  document.body.dataset.view = key;
  view.hidden = key === 'm';
  if (key === 'm') { R.enter(); shown = key; return; }
  R.leave();
  if (key === 'home') home(); if (key === 'i') { if (arg) query = ''; indexView(['surahs', 'juz', 'marks'].includes(arg) ? arg : 'surahs'); } if (key === 's') settings();
  if (shown && shown !== key) { scrollTo(0, 0); view.focus({ preventScroll: true }); }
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
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
    navigator.storage?.persist?.();
  } catch { /* يبقى التطبيق يعمل بالإنترنت */ }
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; if (shown === 's') settings(); });

async function start() {
  theme.apply(); T.applyFont();
  try { await K.load(); } catch {
    view.innerHTML = '<div class="fail"><h1>لم يُحمّل المصحف</h1><p>تحقق من اتصالك بالإنترنت ثم أعد المحاولة. بعد أول تحميل يعمل التطبيق دون إنترنت.</p><button class="btn" type="button" id="retry">إعادة المحاولة</button></div>';
    $('#retry').onclick = () => location.reload(); return;
  }
  let p = S.pos?.page ?? 1; try { p = +sessionStorage.getItem('page') || p; } catch { /* غير متاح */ }
  R.setPage(p);
  R.setup({
    ayah: (a) => { if (a === null) T.close(); else T.open(a); },
    turn: () => { const a = T.currentAyah(); if (a !== null && !R.currentPages().includes(K.pageOf(a))) T.close(); },
    view: () => { set('view', S.settings.view === 'big' ? 'mushaf' : 'big'); R.refresh(); },
    jump: jumpDialog,
  });
  onChange(() => { if (saveFailed()) toast('تعذّر الحفظ على هذا الجهاز، وقد تفقد متابعة الورد'); });
  addEventListener('hashchange', route);
  let day = today();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== day) { day = today(); if (shown === 'home') home(); } });
  route(); worker();
}
start();
