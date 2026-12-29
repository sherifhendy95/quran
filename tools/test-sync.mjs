// node tools/test-sync.mjs — اختبارات الدمج بين الأجهزة وسكربت الربط
import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
import { mergeState as M, canon, parseLink } from '../js/sync.js';

const empty = () => ({ v: 1, pos: null, stop: null, marks: [], pageMarks: [], khatma: null, log: {}, finished: [], kt: 0, stopT: 0, posT: 0, gone: {} });
const K = (o = {}) => ({ plan: { mode: 'days', days: 30 }, start: '2026-12-01', startPage: 1, read: {}, ...o });
const eq = (a, b, m) => assert.equal(canon(a), canon(b), m);

// خصائص عامة على حالات عشوائية: الترتيب والتكرار لا يغيّران النتيجة
let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
const day = () => `2026-12-0${1 + rnd(5)}`;
function random() {
  const s = empty();
  s.kt = 1 + rnd(2); s.khatma = rnd(5) ? K({ start: `2026-12-0${s.kt}`, planT: rnd(4), plan: { mode: 'pages', pages: 1 + rnd(3) } }) : null;
  if (s.khatma) { s.khatma.ch = {}; for (let i = 0; i < 8; i++) { const p = 1 + rnd(12); s.khatma.ch[p] = 1 + rnd(6); if (rnd(4)) s.khatma.read[p] = day(); else delete s.khatma.read[p]; } }
  s.stopT = rnd(4); s.stop = rnd(3) ? { kind: 'stop', p: rnd(5) + 1, a: rnd(5) } : null;
  s.posT = rnd(4); s.pos = { page: 1 + rnd(9) };
  for (let i = 0; i < 3; i++) { const a = rnd(5); if (!s.marks.some(m => m.a === a)) s.marks.push({ a, t: 1 + rnd(9) }); s.gone[`a${rnd(5)}`] = rnd(9); }
  for (let i = 0; i < 3; i++) { const p = 1 + rnd(5), q = 1 + rnd(5); s.log[day()] = { r: [p], c: { [p]: rnd(5), [q]: rnd(5) }, ...(rnd(3) ? {} : { d: 1 }) }; }
  return s;
}
for (let i = 0; i < 4000; i++) {
  const a = random(), b = random(), c = random(), ab = M(a, b);
  eq(M(ab, c), M(a, M(b, c)), 'associative');
  eq(ab, M(b, a), 'commutative'); eq(M(ab, b), ab, 'absorbs'); eq(M(ab, ab), ab, 'idempotent');
}

// جهازان يقرآن من الختمة نفسها: تجتمع القراءتان
const phone = { ...empty(), kt: 5, khatma: K({ read: { 1: 'x', 2: 'x' }, ch: { 1: 10, 2: 11 } }), stop: { kind: 'stop', p: 2, a: 8 }, stopT: 20 };
const ipad = { ...empty(), kt: 5, khatma: K({ read: { 3: 'y' }, ch: { 3: 12, 2: 30 } }) }; // أزال قراءة الصفحة 2 لاحقًا
let m = M(phone, ipad); assert.deepEqual(m.khatma.read, { 1: 'x', 3: 'y' }); assert.equal(m.stop.a, 8);
// اسم الختمة وتذكيرها واستمرارها تتبع آخر تعديل
m = M({ ...phone, khatma: { ...phone.khatma, name: 'أ', repeat: false, planT: 9 } }, { ...ipad, khatma: { ...ipad.khatma, name: 'ب', repeat: true, planT: 3 } }); assert.deepEqual([m.khatma.name, m.khatma.repeat], ['أ', false]);
// آيباد جديد بلا ختمة لا يمسح ختمة الموبايل
eq(M(empty(), phone, true).khatma.read, phone.khatma.read);
// آيباد بختمة أحدث بدأت قبل الربط: ختمة الملف هي المعتمدة عند أول ربط
m = M({ ...empty(), kt: 99, khatma: K() }, phone, true); assert.deepEqual(m.khatma.read, { 1: 'x', 2: 'x' }); assert.equal(m.kt, 5);
// ما قُرئ على الجهاز قبل الربط يُضاف إلى ختمة الملف ولا يضيع، والخطة خطة الملف
m = M({ ...empty(), kt: 99, khatma: K({ read: { 5: 'y', 6: 'y' }, plan: { mode: 'days', days: 7 } }) }, phone, true);
assert.deepEqual(m.khatma.read, { 1: 'x', 2: 'x', 5: 'y', 6: 'y' }); assert.deepEqual(m.khatma.plan, phone.khatma.plan); assert.equal(m.kt, 5);
m = M(phone, { ...empty(), kt: 50 }, true); assert.deepEqual(m.khatma.read, phone.khatma.read); assert.equal(m.kt, 51);
// إلغاء الختمة يصل إلى الجهاز الآخر
assert.equal(M(phone, { ...empty(), kt: 50 }).khatma, null);
// علامة أُزيلت على جهاز لا تعود من الآخر، وإن وُضعت بعد الإزالة بقيت
const mk = { ...empty(), marks: [{ a: 5, t: 10 }] };
assert.equal(M(mk, { ...empty(), gone: { a5: 11 } }).marks.length, 0); assert.equal(M(mk, { ...empty(), gone: { a5: 9 } }).marks.length, 1);

const url = `https://script.google.com/macros/s/${'A'.repeat(40)}/exec`, key = 'k'.repeat(64);
assert.deepEqual(parseLink(` ${url}?k=${key} `), { url, key });
for (const bad of ['', url, `${url}?k=short`, `https://evil.example/macros/s/${'A'.repeat(40)}/exec?k=${key}`, `http://script.google.com/macros/s/${'A'.repeat(40)}/exec?k=${key}`, `${url}?k=${key}&x=1`]) assert.equal(parseLink(bad), null, bad);

/* ---------- سكربت الربط على محاكاة مصغرة لخدمات جوجل ---------- */
export function fakeSheet() {
  const props = {}, sheets = {}; let locked = false;
  const mkSheet = name => ({
    name, cells: [], getLastRow() { return this.cells.length; }, clearContents() { this.cells = []; },
    getRange(r, c, n = 1, w = 1) {
      const sh = this;
      return {
        setNumberFormat() { return this; },
        getValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: w }, (_, j) => sh.cells[r - 1 + i]?.[c - 1 + j] ?? '')),
        setValues(v) { assert.equal(v.length, n); v.forEach((row, i) => { assert.equal(row.length, w); row.forEach((x, j) => { assert.ok(String(x).length <= 50000, 'cell limit'); (sh.cells[r - 1 + i] ??= [])[c - 1 + j] = x; }); }); return this; },
        setFontSize() { return this; }, setFontWeight() { return this; }, setValue(x) { return this.setValues([[x]]); }, setFormula(x) { return this.setValues([[x]]); },
      };
    },
    setRightToLeft() {}, hideSheet() {}, setColumnWidth() {}, setFrozenRows() {},
  });
  const ss = { getId: () => 'id', getSheetByName: n => sheets[n] ?? null, insertSheet: n => (sheets[n] = mkSheet(n)), setActiveSheet() {}, moveActiveSheet() {} };
  const ctx = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { assert.equal(typeof v, 'string'); props[k] = v; } }) },
    Utilities: { getUuid: () => '0f8fad5b-d9cb-469f-a165-70867728950e' },
    LockService: { getScriptLock: () => ({ tryLock: () => !locked && (locked = true), releaseLock: () => { locked = false; } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
  });
  vm.runInContext(fs.readFileSync(path.resolve(import.meta.dirname, 'sheet-link.gs'), 'utf8'), ctx);
  ctx.setup();
  return { props, sheets, post: text => ctx.doPost({ postData: { contents: text } }).text };
}
const g = fakeSheet(), post = o => JSON.parse(g.post(JSON.stringify(o))), k = g.props.key;
assert.equal(k.length, 64);
assert.equal(post({ op: 'check', key: 'wrong', rev: 0 }).error, 'key'); assert.equal(post({ op: 'check', rev: 0 }).error, 'key');
assert.equal(JSON.parse(g.post('{bad')).error, 'format'); assert.equal(post({ key: k, op: 'save', rev: 0, state: { v: 9 } }).error, 'format');
const big = { ...phone, log: Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`d${i}`, { r: Array.from({ length: 20 }, (_, j) => j) }])) };
assert.deepEqual(post({ key: k, op: 'save', rev: -1, state: big, rows: [['a', '=1+1']] }), { saved: true, rev: 1 });
assert.ok(g.sheets['بيانات'].cells.length > 1); // قُسمت على خلايا
let r = post({ key: k, op: 'save', rev: -1, state: ipad, rows: [] }); assert.equal(r.rev, 1); eq(r.state, big); assert.ok(!r.saved);
assert.deepEqual(post({ key: k, op: 'check', rev: 1 }), { rev: 1 }); eq(post({ key: k, op: 'check', rev: 0 }).state, big);
assert.ok(post({ key: k, op: 'save', rev: 1, state: phone, rows: [['موضع التوقف', 'x']] }).saved); eq(post({ key: k, op: 'check', rev: 0 }).state, phone);
assert.equal(g.sheets['وردي'].cells[1][0], 'موضع التوقف');
console.log('اختبارات الربط ناجحة');
