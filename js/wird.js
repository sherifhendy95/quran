// حساب الورد اليومي والختمة. دوال خالصة بلا واجهة، مختبرة في tools/test.mjs
export const TOTAL = 604;

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n));
}
export function daysBetween(a, b) {
  const t = k => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 864e5);
}

// آخر صفحة لكل يوم في الخطط المقسومة على السور أو الأجزاء أو الأحزاب، والصفحة المشتركة مع ما قبلها. السبعة تحزيب الصحابة: ٣ سور ثم ٥ ثم ٧ ثم ٩ ثم ١١ ثم ١٣ ثم المفصّل
// والأربعة عشر والواحد والعشرون كل حزب من السبعة على يومين أو ثلاثة. و٣٠ جزء كل يوم، و٦٠ حزب كل يوم. والباقي أقرب تقسيم متساوٍ بسور كاملة
export const CUTS = {
  3: [207, 410, 604],
  5: [127, 248, 366, 482, 604],
  7: [106, 207, 281, 366, 445, 517, 604],
  10: [76, 127, 186, 248, 304, 366, 427, 482, 541, 604],
  14: [53, 106, 157, 207, 244, 281, 324, 366, 406, 445, 481, 517, 561, 604],
  15: [49, 76, 127, 176, 207, 248, 281, 321, 366, 410, 445, 482, 525, 561, 604],
  21: [35, 71, 106, 140, 173, 207, 232, 256, 281, 309, 338, 366, 392, 419, 445, 469, 493, 517, 546, 575, 604],
  30: [21, 41, 61, 81, 101, 121, 141, 161, 181, 201, 221, 241, 261, 281, 301, 321, 341, 361, 381, 401, 421, 441, 461, 481, 502, 521, 541, 561, 581, 604],
  60: [11, 21, 31, 41, 51, 62, 72, 81, 92, 101, 112, 121, 131, 141, 150, 161, 172, 181, 192, 201, 211, 221, 231, 241, 251, 261, 272, 281, 292, 301, 312, 321, 331, 341, 351, 361, 371, 381, 391, 401, 413, 421, 431, 441, 451, 461, 471, 481, 491, 502, 513, 521, 531, 541, 552, 561, 571, 581, 591, 604],
};
const cutsOf = plan => (plan.mode === 'days' && plan.cut && CUTS[plan.days]) || null;

// plan: { mode: 'days', days } أو { mode: 'days', days, cut: true } بتقسيم CUTS أو { mode: 'free' } بلا موعد أو { mode: 'days', days, from, to } بتاريخين أو { mode: 'pages', pages }
export const datesPlan = (from, to) => ({ mode: 'days', days: daysBetween(from, to) + 1, from, to });
export function newKhatma(plan, startPage, today) {
  const read = {};
  for (let p = 1; p < startPage; p++) read[p] = '0'; // قُرئت قبل استخدام التطبيق
  return { plan, start: plan.from ?? today, startPage, read };
}

// ورد اليوم N صفحة: كل ما قُرئ اليوم من الختمة في أي موضع، ثم أول الصفحات الباقية حتى يكتمل العدد.
export function wirdFor(khatma, today) {
  const { plan, read, start, startPage } = khatma;
  const open = [], done = [], left = []; // open: ما لم يُقرأ حتى نهاية أمس
  for (let p = 1; p <= TOTAL; p++) {
    if (read[p] !== undefined && read[p] !== today) continue;
    open.push(p); (read[p] === today ? done : left).push(p);
  }
  if (plan.mode === 'free') {
    const readCount = Object.keys(read).length, remaining = TOTAL - readCount;
    return { free: true, pages: done, done, todo: [], next: left[0] ?? null, early: today < start, target: null, daysLeft: null, open: open.length, readCount, remaining, finish: null, complete: done.length > 0, khatmaDone: remaining === 0 };
  }
  const cuts = cutsOf(plan);
  if (cuts) { // حتى نهاية قسم اليوم وما فات قبله. ومن سبق خطته أو جاوز مدتها فله القسم التالي مما لم يقرأ
    const day = Math.max(0, daysBetween(start, today)), end = Math.max(cuts[day] ?? 0, cuts.find(c => c >= (open[0] ?? TOTAL)));
    const todo = left.filter(p => p <= end), pages = [...done, ...todo].sort((a, b) => a - b), early = today < start;
    const readCount = Object.keys(read).length, remaining = TOTAL - readCount;
    const after = cuts.filter((c, i) => c > end && open.some(p => p <= c && p > cuts[i - 1])).length;
    return { pages, done, todo, next: todo[0] ?? null, early, target: open.filter(p => p <= end).length, daysLeft: plan.days - day, open: open.length, readCount, remaining, finish: addDays(early ? start : today, after), complete: pages.length > 0 && !todo.length, khatmaDone: remaining === 0 };
  }
  let target, daysLeft = null;
  if (plan.mode === 'days') {
    daysLeft = plan.days - Math.max(0, daysBetween(start, today));
    target = daysLeft >= 1 ? Math.ceil(open.length / daysLeft) : Math.ceil((TOTAL - startPage + 1) / plan.days);
  } else target = plan.pages;
  const todo = left.slice(0, Math.max(0, target - done.length));
  const pages = [...done, ...todo].sort((a, b) => a - b);
  const readCount = Object.keys(read).length;
  const remaining = TOTAL - readCount;
  // الموعد المتوقع: ما يبقى بعد إتمام ورد اليوم مقسومًا على معدل اليوم
  const early = today < start; // ختمة محددة بتاريخ لم يحن بعد
  const finish = addDays(early ? start : today, target ? Math.ceil((open.length - pages.length) / target) : 0);
  return { pages, done, todo, next: todo[0] ?? null, early, target, daysLeft, open: open.length, readCount, remaining, finish, complete: pages.length > 0 && !todo.length, khatmaDone: remaining === 0 };
}

// بتلات الختمة: بتلة لكل يوم في الخطة، تتقاسم الصفحات التي لم تُقرأ قبل بدايتها، وتمتلئ بالترتيب بعدد ما قُرئ منذ البداية
export function petals(khatma, today) {
  const { plan, read, start } = khatma;
  let total = 0, got = 0;
  for (let p = 1; p <= TOTAL; p++) if (read[p] === undefined) total++; else if (read[p] >= start) { total++; got++; }
  const byDays = plan.mode === 'days', cuts = cutsOf(plan), n = byDays ? plan.days : plan.mode === 'free' ? 30 : Math.max(1, Math.ceil(total / plan.pages));
  // أقسام السور: صفحات كل يوم منها ما لم يُقرأ قبل بداية الخطة
  const upTo = cuts && [0, ...cuts].map((c) => { let k = 0; for (let p = 1; p <= c; p++) if (read[p] === undefined || read[p] >= start) k++; return k; });
  const edge = i => (cuts ? upTo[i] : byDays || plan.mode === 'free' ? Math.round(i * total / n) : Math.min(total, i * plan.pages));
  const days = Array.from({ length: n }, (_, i) => { const size = edge(i + 1) - edge(i); return { size, done: Math.max(0, Math.min(size, got - edge(i))) }; });
  const day = daysBetween(start, today) + 1, open = days.findIndex(d => d.done < d.size) + 1;
  return { days, now: byDays ? (day >= 1 && day <= n ? day : 0) : open };
}

// صفحات متصلة تُجمع: [1, 2, 3, 7] تصبح [[1, 3], [7, 7]]
export function runs(pages) {
  const out = [];
  for (const p of pages) if (out.length && out.at(-1)[1] === p - 1) out.at(-1)[1] = p; else out.push([p, p]);
  return out;
}
// كيف يُعرض الورد: من span[0] إلى آخرها، دون skip مما قُرئ من قبل، وapart ما قرأه اليوم في موضع آخر
export function outline(w, khatma) {
  const whole = skipped(w.pages);
  if (whole.every(([a, b]) => { for (let p = a; p <= b; p++) if (khatma.read[p] === undefined) return false; return true; })) return { span: w.pages, skip: whole, apart: [] };
  return { span: w.todo, skip: skipped(w.todo), apart: runs(w.done) };
}

// صفحات قُرئت من قبل فتخطاها الورد: مجموعات متصلة [من، إلى]
export function skipped(pages) {
  const out = [];
  pages.forEach((p, i) => { if (i && p > pages[i - 1] + 1) out.push([pages[i - 1] + 1, p - 1]); });
  return out;
}

export function streak(log, today) {
  let n = 0, k = today;
  if (!log[k]?.d) k = addDays(k, -1); // يوم لم ينته بعد لا يقطع السلسلة
  while (log[k]?.d) { n++; k = addDays(k, -1); }
  return n;
}

// الختمة المستمرة: بعد إتمامها تبدأ مثلها في اليوم التالي لآخر قراءة. الخطة بتاريخين تصير بعدد أيامها
export function nextKhatma(k, today) {
  const last = Object.values(k.read).reduce((a, b) => (b > a ? b : a), '0'), after = last === '0' ? today : addDays(last, 1);
  const { from, to, ...plan } = k.plan;
  return { ...newKhatma(plan, 1, today), start: after > today ? after : today, again: true, repeat: true, ...(k.name ? { name: k.name } : {}), ...(k.remind ? { remind: k.remind } : {}) };
}
