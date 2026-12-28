/**
 * ربط تطبيق المصحف بهذا الملف: التطبيق يكتب التقدّم في تبويب «وردي»، والأجهزة تتزامن عبره.
 * التركيب: من الملف Extensions ← Apps Script، الصق هذا الكود، شغّل setup مرة واحدة،
 * ثم Deploy ← New deployment ← Web app (Execute as: Me، Who has access: Anyone)،
 * والصق رابط النشر في تبويب «الربط» ليظهر زر «اربط هذا الجهاز».
 * الصلاحية المطلوبة هي هذا الملف وحده.
 * @OnlyCurrentDoc
 */
var SUMMARY = 'وردي', LINK = 'الربط', DATA = 'بيانات', APP = 'https://sherifhendy95.github.io/quran/';

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), props = PropertiesService.getScriptProperties();
  if (!props.getProperty('key')) props.setProperty('key', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  props.setProperty('sheet', ss.getId());
  var main = sheet_(ss, SUMMARY); main.setRightToLeft(true); ss.setActiveSheet(main); ss.moveActiveSheet(1);
  if (!main.getLastRow()) main.getRange(1, 1).setValue('لم يصل تقدّم بعد. اربط التطبيق أولًا.');
  sheet_(ss, DATA).hideSheet();
  var link = sheet_(ss, LINK); link.setRightToLeft(true);
  link.getRange(1, 1, 5, 1).setValues([['رابط النشر من Apps Script (الصقه هنا في B1)'], ['المفتاح'], ['افتح هذا الملف على الجهاز الذي تريد ربطه واضغط'], ['أو انسخ هذا الرابط والصقه في إعدادات التطبيق (لتطبيق الشاشة الرئيسية على iPhone وiPad)'], ['لا تشارك هذا الملف: من معه الرابط يقرأ تقدّمك ويعدّله']]);
  link.getRange(2, 2).setNumberFormat('@').setValue(props.getProperty('key'));
  link.getRange(3, 2).setFormula('=IF(B1="","",HYPERLINK("' + APP + '#/link/"&ENCODEURL(B4),"اربط هذا الجهاز"))').setFontSize(16).setFontWeight('bold');
  link.getRange(4, 2).setFormula('=IF(B1="","",TRIM(B1)&"?k="&B2)');
  link.setColumnWidth(1, 380); link.setColumnWidth(2, 620);
}

function sheet_(ss, name) { return ss.getSheetByName(name) || ss.insertSheet(name); }
function reply_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doGet() { return ContentService.createTextOutput('mushaf link'); }

function doPost(e) {
  var props = PropertiesService.getScriptProperties(), body;
  try {
    if (!e.postData || e.postData.contents.length > 2000000) return reply_({ error: 'size' });
    body = JSON.parse(e.postData.contents);
  } catch (err) { return reply_({ error: 'format' }); }
  if (!body || typeof body.key !== 'string' || body.key !== props.getProperty('key')) return reply_({ error: 'key' });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return reply_({ error: 'busy' });
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(props.getProperty('sheet'));
    var data = sheet_(ss, DATA), rev = Number(props.getProperty('rev') || 0);
    if (body.op === 'check') return reply_(body.rev === rev ? { rev: rev } : { rev: rev, state: load_(data) });
    if (body.op !== 'save' || !body.state || body.state.v !== 1) return reply_({ error: 'format' });
    // جهاز آخر حفظ بعدك: خذ نسخته وادمجها ثم أعد الحفظ
    if (rev > 0 && body.rev !== rev) return reply_({ rev: rev, state: load_(data) });
    store_(data, JSON.stringify(body.state));
    summary_(sheet_(ss, SUMMARY), body.rows);
    props.setProperty('rev', String(rev + 1));
    return reply_({ saved: true, rev: rev + 1 });
  } finally { lock.releaseLock(); }
}

function load_(sh) {
  var n = sh.getLastRow(); if (!n) return null;
  return JSON.parse(sh.getRange(1, 1, n, 1).getValues().map(function (r) { return String(r[0]).slice(1); }).join(''));
}
function store_(sh, text) {
  // الخلية تتسع لخمسين ألف حرف، والعلامة الأولى تمنع تفسير المقطع كمعادلة أو رقم
  var parts = []; for (var i = 0; i < text.length; i += 45000) parts.push(['|' + text.slice(i, i + 45000)]);
  sh.clearContents(); sh.getRange(1, 1, parts.length, 1).setNumberFormat('@').setValues(parts);
}
function summary_(sh, rows) {
  if (!Array.isArray(rows)) return;
  var clean = rows.slice(0, 60).map(function (r) { return [String(r[0]).slice(0, 200), String(r[1]).slice(0, 500)]; });
  clean.unshift(['البند', 'التفاصيل']);
  clean.push(['ملاحظة', 'يكتب تطبيق المصحف هذا الجدول تلقائيًا. إن كان تاريخ اليوم بعد «آخر تحديث» فلم يُسجّل شيء اليوم بعد.']);
  sh.clearContents(); sh.getRange(1, 1, clean.length, 2).setNumberFormat('@').setValues(clean);
  sh.setColumnWidth(1, 280); sh.setColumnWidth(2, 460); sh.setFrozenRows(1);
}
