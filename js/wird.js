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

// plan: { mode: 'days', days } أو { mode: 'days', days, from, to } بتاريخين أو { mode: 'pages', pages }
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
  const byDays = plan.mode === 'days', n = byDays ? plan.days : Math.max(1, Math.ceil(total / plan.pages));
  const edge = i => (byDays ? Math.round(i * total / n) : Math.min(total, i * plan.pages));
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
