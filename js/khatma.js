// صفحة إضافة الختمة وتعديلها، وقائمة المدد
import * as K from './quran.js';
import { S, set, startKhatma, changePlan, describeKhatma, planChanged, preview, reached, setReached, today } from './store.js';
import { addDays, datesPlan, TOTAL } from './wird.js';
import { PRAYERS, AFTER, MAX_DAYS, prayerTimes, utcDate, dailyICS, prayerICS } from './remind.js';
import { $, $$, esc, toast, dialog, download } from './ui.js';

const { ar } = K;
export const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const fmt = (d, o) => new Intl.DateTimeFormat('ar-u-nu-arab', o).format(d);
export const dateText = k => fmt(parse(k), { day: 'numeric', month: 'long', year: 'numeric' });
// تمييز العدد: ٣ صفحات، ١١ صفحة
export function count(n, one, two, few, many) {
  if (n === 1) return one; if (n === 2) return two;
  const r = n % 100; return `${ar(n)} ${r >= 3 && r <= 10 ? few : many}`;
}
export const pagesN = n => count(n, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة');
export const daysN = n => count(n, 'يوم واحد', 'يومان', 'أيام', 'يومًا');

const PARTS = [
  [30, 'جزء كل يوم', 'ختمة في الشهر، نحو ٢٠ صفحة في اليوم.'],
  [60, 'حزب كل يوم', 'نصف جزء، نحو ١٠ صفحات في اليوم.'],
];
const SURAHS = [
  [7, 'ختمة الصحابة', 'على تحزيبهم رضي الله عنهم: ٣ سور، ثم ٥، ثم ٧، ثم ٩، ثم ١١، ثم ١٣، ثم المفصّل.'],
  [14, 'ختمة الصحابة في أسبوعين', 'كل يومين حزب من أحزاب الصحابة السبعة.'],
  [21, 'ختمة الصحابة في ثلاثة أسابيع', 'كل ٣ أيام حزب من أحزاب الصحابة السبعة.'],
  [15, 'سور كاملة كل يوم', 'نحو جزأين في اليوم.'],
  [10, 'سور كاملة كل يوم', 'نحو ٣ أجزاء في اليوم.'],
  [5, 'سور كاملة كل يوم', 'نحو ٦ أجزاء في اليوم.'],
  [3, 'سور كاملة كل يوم', 'نحو ١٠ أجزاء في اليوم.'],
];
const cutName = days => [...PARTS, ...SURAHS].find(x => x[0] === days)[1];
export const planName = p => (p.mode === 'free' ? 'بدون عدد محدد من الأيام' : p.mode === 'pages' ? `${pagesN(p.pages)} كل يوم` : p.cut ? `${daysN(p.days)}: ${cutName(p.days)}` : p.to ? `ختمة من ${dateText(p.from)} إلى ${dateText(p.to)}، ${daysN(p.days)}` : `ختمة في ${daysN(p.days)}`);
export function defaultName() {
  try { const o = c => new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', c).formatToParts(new Date()); return `الختمة - ${o({ month: 'long' }).find(x => x.type === 'month').value} ${o({ year: 'numeric' }).find(x => x.type === 'year').value}`; } catch { return 'الختمة'; }
}

const pills = (name, opts, now, cls = '') => `<div class="pills ${cls}" role="radiogroup">${opts.map(([v, n]) => `<label><input type="radio" name="${name}" value="${v}"${v === now ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div>`;
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const surahAt = a => K.Q.surahs[K.surahOf(a)].name;
// آخر سورة في الصفحة، ولا تُعد سورة لم يبدأ منها فيها إلا أولها
const lastSurah = (p) => { const a = K.lastAyahOn(p), s = K.surahOf(a), { first, count: n } = K.Q.surahs[s]; return K.Q.surahs[a < first + n - 1 && first > K.firstAyahOn(p) ? s - 1 : s].name; };

export function khatmaPage(view, back) {
  const k = S.khatma, rem = k?.remind ?? { at: k ? S.settings.reminder : '16:00' };
  let plan = k?.plan ?? null;
  view.innerHTML = `<form class="kform" id="kform">
    <button class="ib" type="button" id="k-back" aria-label="رجوع"><svg><use href="#i-right"/></svg></button>
    <h1>${k ? 'عدّل الختمة' : 'أضف ختمة جديدة'}</h1>
    <h2><label for="k-name">اسم الختمة</label></h2>
    <input class="kname" id="k-name" maxlength="60" autocomplete="off" value="${esc(k ? k.name ?? 'الختمة' : defaultName())}">
    <h2>مدة الختمة</h2>
    <button class="kdur" type="button" id="k-dur" aria-haspopup="dialog"><span></span><svg><use href="#i-left"/></svg></button>
    <p class="result" id="k-hint" aria-live="polite"></p>
    <div class="card"><label class="num"><span>${k ? 'قرأت في هذه الختمة حتى صفحة' : 'أبدأ من صفحة'}</span><input id="k-page" type="number" inputmode="numeric" required ${k ? `min="0" max="603" value="${reached()}"` : 'min="1" max="604" value="1"'}></label></div>
    <h2>وقت التذكير المفضل</h2>
    <div class="card">${pills('rem', [['at', 'وقت محدد'], ['pray', 'مرتبط بالصلاة']], rem.pray ? 'pray' : 'at')}
      <label class="num" id="k-atrow"><span>ذكّرني الساعة</span><input id="k-at" type="time" required value="${rem.at ?? '16:00'}"></label>
      <div id="k-prayrow">${pills('pray', Object.entries(PRAYERS), rem.pray ?? 'asr', 'five')}</div>
      <p class="muted" id="k-rhint" aria-live="polite"></p></div>
    <div class="card"><label class="num"><span>ختمة مستمرة</span><input class="switch" type="checkbox" role="switch" id="k-repeat"${k?.repeat ? ' checked' : ''}></label></div>
    <p class="note">حين تتم هذه الختمة تبدأ ختمة جديدة بالخطة نفسها من اليوم التالي.</p>
    <button class="btn">${k ? 'احفظ' : 'إنشاء'}</button></form>`;
  const f = $('#kform', view), page = $('#k-page', f), was = +page.value, at = $('#k-at', f);
  const paint = () => {
    const d = $('#k-dur', f); d.classList.toggle('empty', !plan); $('span', d).textContent = plan ? planName(plan) : 'اختر مدة الختمة';
    $('#k-hint', f).innerHTML = plan && page.checkValidity() ? describe(plan, +page.value) : '';
  };
  const remind = () => {
    const pray = f.rem.value === 'pray', { loc } = S.settings, out = $('#k-rhint', f);
    $('#k-atrow', f).hidden = pray; $('#k-prayrow', f).hidden = !pray; at.disabled = pray;
    if (!pray) { out.textContent = 'ينبهك تقويم جهازك، وتضيف التذكير إليه بعد الحفظ.'; return; }
    if (!loc) { out.innerHTML = 'تُحسب المواقيت على جهازك من موقعك. <button type="button" class="more" id="k-loc">حدّد موقعي</button>'; $('#k-loc', f).onclick = locate; return; }
    const t = prayerTimes(today(), loc, zone())[f.pray.value];
    out.textContent = t === null ? 'لا يدخل هذا الوقت اليوم في موقعك. اختر صلاة أخرى أو وقتًا محددًا.' : `بعد دخول وقت ${PRAYERS[f.pray.value]} بنحو ${ar(AFTER)} دقيقة، أي ${fmt(utcDate(today(), t + AFTER), { hour: 'numeric', minute: '2-digit' })} اليوم. المواقيت حسابية تقريبية.`;
  };
  function locate() {
    if (!navigator.geolocation) { toast('هذا الجهاز لا يتيح الموقع. اختر وقتًا محددًا.'); return; }
    $('#k-rhint', f).textContent = 'يُحدد موقعك…';
    navigator.geolocation.getCurrentPosition(({ coords: c }) => { set('loc', { lat: +c.latitude.toFixed(2), lng: +c.longitude.toFixed(2) }); if (f.isConnected) remind(); },
      () => { if (f.isConnected) remind(); toast('تعذّر تحديد الموقع. اسمح به من إعدادات المتصفح، أو اختر وقتًا محددًا.'); }, { timeout: 15000, maximumAge: 864e5 });
  }
  $('#k-back', f).onclick = back;
  const pick = () => durations(plan, k ? null : +page.value, (p) => { plan = p; paint(); });
  $('#k-dur', f).onclick = pick;
  page.oninput = paint;
  f.onchange = (e) => { if (['rem', 'pray'].includes(e.target.name)) { remind(); if (e.target.value === 'pray' && !S.settings.loc) locate(); } };
  f.onsubmit = (e) => {
    e.preventDefault();
    if (!plan) { pick(); return; }
    const pray = f.rem.value === 'pray';
    if (pray && !S.settings.loc) { toast('حدّد موقعك لحساب المواقيت، أو اختر وقتًا محددًا'); return; }
    const next = pray ? { pray: f.pray.value } : { at: at.value }, extra = { name: $('#k-name', f).value.trim() || 'الختمة', repeat: $('#k-repeat', f).checked, remind: next };
    const news = !k || JSON.stringify(k.remind) !== JSON.stringify(next) || planChanged(plan);
    if (!pray) set('reminder', at.value);
    if (!k) startKhatma(plan, +page.value, extra);
    else { if (+page.value !== was) setReached(+page.value); if (planChanged(plan)) changePlan(plan); describeKhatma(extra); }
    back(); toast(k ? 'حُفظت الختمة' : 'بدأت الختمة، بالتوفيق');
    if (news) setTimeout(() => offerReminder(Boolean(k)), 0);
  };
  paint(); remind();
}

// ماذا تعني الخطة: ورد اليوم الأول وموعد الختم
function describe(plan, page) {
  const w = preview(plan, page);
  if (w.free) return `<b>اقرأ على مهلك</b><span>تتابع الختمة من حيث توقفت، بلا ورد محدد ولا موعد.</span>`;
  if (!w.pages.length) return '';
  const end = `تختم يوم ${dateText(w.finish)}.`;
  if (plan.cut) {
    const todo = w.todo.length ? w.todo : w.pages, a = surahAt(K.ayahOnPage(todo[0])), b = lastSurah(todo.at(-1));
    return `<b>ورد اليوم ${pagesN(todo.length)}، صفحات ${ar(todo[0])}–${ar(todo.at(-1))}</b><span>${a === b ? `سورة ${a}` : `من سورة ${a} إلى ${b}`}. ${end}</span>`;
  }
  return `<b>وردك اليومي ${pagesN(w.target)}</b><span>${end}${plan.mode === 'days' ? ' وإن فاتك يوم وُزّعت صفحاته على الأيام الباقية.' : ''}</span>`;
}

function offerReminder(edited) {
  const { remind, plan, start, repeat } = S.khatma, t = today(), from = start > t ? start : t;
  const days = plan.mode === 'days' && !repeat ? Math.max(1, plan.days - Math.max(0, Math.round((parse(from) - parse(start)) / 864e5))) : null;
  dialog(`<h2>أضف التذكير إلى تقويمك</h2><p>${remind.pray ? `كل يوم بعد ${PRAYERS[remind.pray]} بنحو ${ar(AFTER)} دقيقة${days && days <= MAX_DAYS ? '' : `، لأول ${ar(MAX_DAYS)} يومًا. بعدها أضفه من جديد من «عدّل الختمة»`}.` : `كل يوم الساعة ${fmt(new Date(2026, 0, 1, ...remind.at.split(':').map(Number)), { hour: 'numeric', minute: '2-digit' })}.`} التطبيق لا ينبهك وهو مغلق، فتقويم جهازك يتولى ذلك.</p>${edited ? '<p class="muted">إن أضفت تذكيرًا من قبل فاحذفه من التقويم حتى لا يتكرر.</p>' : ''}
    <div class="acts"><button class="btn" type="button" id="k-ics">أضف للتقويم</button><button class="btn quiet" type="button" data-close>ليس الآن</button></div>`, (d) => {
    $('#k-ics', d).onclick = () => {
      download('wird.ics', 'text/calendar', remind.pray ? prayerICS(remind.pray, S.settings.loc, zone(), from, days) : dailyICS(remind.at, from, days));
      d.close(); toast('افتح الملف لإضافة التذكير إلى تقويمك');
    };
  });
}

/* قائمة المدد */
function durations(plan, startPage, done) {
  const page = startPage ?? reached(), cutNow = plan?.cut ? plan.days : null, custom = plan && !plan.cut && plan.mode !== 'free';
  const from = plan?.from ?? today(), to = plan?.to ?? addDays(from, 29), mode = !custom ? 'days' : plan.to ? 'dates' : plan.mode;
  const row = (v, icon, title, text, on) => `<li><label><svg><use href="#i-${icon}"/></svg><span><b>${title}</b><small>${text}</small></span><input type="radio" name="dur" value="${v}"${on ? ' checked' : ''}></label></li>`;
  const list = (rows, icon) => `<ul class="dlist">${rows.map(([d, n, t]) => row(d, icon, `${daysN(d)}: ${n}`, t, cutNow === d)).join('')}</ul>`;
  dialog(`<header><h2>مدة الختمة</h2><button class="ib" type="button" data-close aria-label="إغلاق"><svg><use href="#i-x"/></svg></button></header>
    <ul class="dlist">${row('free', 'inf', 'بدون عدد محدد من الأيام', 'اقرأ على مهلك، وتتابع الختمة من حيث توقفت.', plan?.mode === 'free')}</ul>
    <h3>بالأجزاء والأحزاب</h3>${list(PARTS, 'book')}
    <h3>بالسور الكاملة</h3>${list(SURAHS, 'stand')}
    <h3>خطة مخصصة</h3>
    <form class="card" id="d-form">${pills('mode', [['days', 'عدد الأيام'], ['dates', 'التواريخ'], ['pages', 'الصفحات']], mode)}
      <label class="num" data-for="days"><span>عدد الأيام</span><input id="d-days" type="number" inputmode="numeric" min="1" max="${TOTAL}" required value="${custom && plan.days ? plan.days : 30}"></label>
      <label class="num" data-for="dates"><span>من تاريخ</span><input id="d-from" type="date" required value="${from}"></label>
      <label class="num" data-for="dates"><span>إلى تاريخ</span><input id="d-to" type="date" required value="${to}"></label>
      <label class="num" data-for="pages"><span>صفحات كل يوم</span><input id="d-pages" type="number" inputmode="numeric" min="1" max="${TOTAL}" required value="${plan?.pages ?? 10}"></label>
      <p class="result" id="d-hint" aria-live="polite"></p>
      <button class="btn">اختيار الخطة المخصصة</button></form>`, (d) => {
    d.classList.add('durs'); d.addEventListener('close', () => d.classList.remove('durs'), { once: true }); d.scrollTop = 0;
    const choose = (p) => { d.close(); done(p); };
    for (const r of $$('[name=dur]', d)) r.onclick = () => choose(r.value === 'free' ? { mode: 'free' } : { mode: 'days', days: +r.value, cut: true });
    const f = $('#d-form', d), a = $('#d-from', f), b = $('#d-to', f), out = $('#d-hint', f);
    const read = () => (f.mode.value === 'dates' ? datesPlan(a.value, b.value) : f.mode.value === 'pages' ? { mode: 'pages', pages: +$('#d-pages', f).value } : { mode: 'days', days: +$('#d-days', f).value });
    const paint = () => {
      for (const l of $$('[data-for]', f)) { l.hidden = l.dataset.for !== f.mode.value; $('input', l).disabled = l.hidden; }
      out.textContent = '';
      if (f.mode.value === 'dates' && a.value) { // من يوم واحد إلى ٦٠٤ أيام، ولا تنتهي قبل اليوم
        b.min = a.value > today() ? a.value : today(); b.max = addDays(a.value, TOTAL - 1);
        if (b.value && b.value < b.min) out.textContent = b.value < a.value ? 'اجعل تاريخ النهاية بعد تاريخ البداية.' : 'اجعل تاريخ النهاية اليوم أو بعده.';
        else if (b.value > b.max) out.textContent = `أطول مدة ${daysN(TOTAL)}، صفحة كل يوم. قرّب تاريخ النهاية.`;
      }
      if (f.checkValidity()) out.innerHTML = describe(read(), page || (S.khatma ? 0 : 1));
    };
    f.oninput = paint; f.onsubmit = (e) => { e.preventDefault(); choose(read()); };
    paint();
  });
}
