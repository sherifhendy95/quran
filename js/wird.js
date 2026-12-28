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

// plan: { mode: 'days', days } أو { mode: 'pages', pages }
export function newKhatma(plan, startPage, today) {
  const read = {};
  for (let p = 1; p < startPage; p++) read[p] = '0'; // قُرئت قبل استخدام التطبيق
  return { plan, start: today, startPage, read };
}

// ورد اليوم: أول N صفحة لم تُقرأ حتى نهاية أمس. القائمة لا تتغير أثناء اليوم مهما قرأت.
export function wirdFor(khatma, today) {
  const { plan, read, start, startPage } = khatma;
  const before = p => read[p] !== undefined && read[p] !== today;
  const unread = [];
  for (let p = 1; p <= TOTAL; p++) if (!before(p)) unread.push(p);
  let target, daysLeft = null;
  if (plan.mode === 'days') {
    daysLeft = plan.days - daysBetween(start, today);
    target = daysLeft >= 1 ? Math.ceil(unread.length / daysLeft) : Math.ceil((TOTAL - startPage + 1) / plan.days);
  } else target = plan.pages;
  const pages = unread.slice(0, target);
  const done = pages.filter(p => read[p] === today);
  const next = pages.find(p => read[p] !== today) ?? null;
  const readCount = Object.keys(read).length;
  const remaining = TOTAL - readCount;
  // الموعد المتوقع: ما يبقى بعد إتمام ورد اليوم مقسومًا على معدل اليوم
  const afterToday = unread.length - pages.length;
  const finish = addDays(today, target ? Math.ceil(afterToday / target) : 0);
  return { pages, done, next, target, daysLeft, readCount, remaining, finish, complete: pages.length > 0 && done.length === pages.length, khatmaDone: remaining === 0 };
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
