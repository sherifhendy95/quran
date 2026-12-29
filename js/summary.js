// أين وصل القارئ: لزر «أكمل الورد»، وللملخص المكتوب في ملف الربط
import * as K from './quran.js';
import { S, wird, today } from './store.js';
import { wirdFor, outline, addDays, streak, TOTAL } from './wird.js';

// موضع التوقف أو العلامة أولًا، ما لم يصفح القارئ صفحته بعد وضعها.
// وإلا فالصفحة التي وصل إليها إن كانت من الورد ولم تُقرأ، ثم أول صفحة باقية
export const pendingStop = () => Boolean(S.stop && !S.stop.passed);
export const stopAyah = () => S.stop.a ?? K.ayahOnPage(S.stop.p);
export function goalAyah(w) {
  if (pendingStop()) return stopAyah();
  const p = (w.free ? S.pos && S.khatma.read[S.pos.page] === undefined : w.pages.includes(S.pos?.page) && !w.done.includes(S.pos.page)) ? S.pos.page : w.next;
  return p && K.ayahOnPage(p);
}

const place = a => `سورة ${K.Q.surahs[K.surahOf(a)].name.normalize('NFC').replace(/[\u064b-\u0652\u0670\u06e1\u0653]/g, '')}، الآية ${K.numberOf(a)}، الحزب ${K.hizbOfAyah(a)}، صفحة ${K.pageOf(a)}`;
const spot = (p, a) => `صفحة ${p} (${place(a).split('، الحزب')[0]})`;
const list = r => r.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join('، ');
const span = (w) => {
  if (!w.pages.length) return 'لا شيء';
  const { span: p, skip, apart } = outline(w, S.khatma);
  return [`${w.pages.length} صفحة`, apart.length && `قرأ منها اليوم صفحات ${list(apart)}`, p.length && `${apart.length ? 'والباقي ' : ''}من ${spot(p[0], K.ayahOnPage(p[0]))} إلى ${spot(p.at(-1), K.lastAyahOn(p.at(-1)))}`, skip.length && `عدا ما قرأه من قبل: ${list(skip)}`].filter(Boolean).join('، ');
};

export function rows(now = new Date()) {
  const t = today(), w = wird(), out = [['آخر تحديث', `${t} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`]];
  const add = (k, v) => out.push([k, String(v)]);
  add(S.stop?.kind === 'mark' ? 'موضع التوقف (علامة صفحة)' : 'موضع التوقف', S.stop ? place(stopAyah()) : 'لم يُحدد');
  if (S.pos) add('آخر صفحة فتحها', place(K.ayahOnPage(S.pos.page)));
  if (w?.khatmaDone) add('الختمة', 'اكتملت');
  else if (w?.free) {
    add('قرأ اليوم', `${w.done.length} صفحة`);
    if (w.next) add('يكمل الختمة من', place(goalAyah(w)));
    add('الختمة', `قرأ ${w.readCount} من ${TOTAL} صفحة (${Math.floor(w.readCount / TOTAL * 100)}%)`);
    add('خطة الورد', 'بدون عدد محدد من الأيام');
  } else if (w) {
    add(`ورد يوم ${t}`, span(w));
    add('قرأ من ورد اليوم', `${w.done.length} من ${w.pages.length} صفحة`);
    add('الباقي من ورد اليوم', `${w.pages.length - w.done.length} صفحة`);
    add('اكتمل ورد اليوم', w.complete ? 'نعم' : 'لا');
    if (w.next) add('يكمل الورد من', place(goalAyah(w)));
    add(`الورد يوم ${addDays(t, 1)} إن لم يقرأ المزيد`, span(wirdFor(S.khatma, addDays(t, 1))));
    add('الختمة', `قرأ ${w.readCount} من ${TOTAL} صفحة (${Math.floor(w.readCount / TOTAL * 100)}%)`);
    add('الختم المتوقع', w.finish);
    add('خطة الورد', S.khatma.plan.mode === 'days' ? `ختمة في ${S.khatma.plan.days} يومًا${S.khatma.plan.cut ? ({ 30: '، جزء كل يوم', 60: '، حزب كل يوم' }[S.khatma.plan.days] ?? ' بسور كاملة') : ''}${S.khatma.plan.to ? `، من ${S.khatma.plan.from} إلى ${S.khatma.plan.to}` : ''}` : `${S.khatma.plan.pages} صفحات كل يوم`);
  } else add('الختمة', 'لا توجد ختمة حاليًا');
  add('أيام متتالية أتم فيها الورد', streak(S.log, t));
  const marks = [...S.pageMarks.map(m => ({ a: K.ayahOnPage(m.p), t: m.t })), ...S.marks].sort((x, y) => y.t - x.t).slice(0, 10);
  marks.forEach((m, i) => add(`علامة ${i + 1}`, place(m.a)));
  for (let i = 0; i < 14; i++) {
    const k = addDays(t, -i), l = S.log[k];
    if (l?.r.length) add(`سجل ${k}`, `${l.r.length} صفحة${l.d ? '، أتم الورد' : ''}`);
  }
  return out;
}
