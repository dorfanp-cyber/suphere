/**
 * sUPhere – שרת התוצאות (Google Apps Script)
 * מדביקים את הקובץ הזה ב: גיליון Google ← תוספים (Extensions) ← Apps Script
 * ומשנים את הסיסמה בשורה הבאה. זו הסיסמה של מסך הבקרה.
 *
 * @OnlyCurrentDoc  (הסקריפט ניגש רק לגיליון הזה ולא לשאר הקבצים בחשבון)
 */
const ADMIN_KEY = "שנו-את-הסיסמה-הזו";

const SHEET_NAME = "תוצאות";
const HEADERS = ["זמן", "שם מלא", "מספר אישי", "נושא", "קוד נושא", "ציון", "תשובות נכונות", "סה\"כ שאלות", "שאלות שגויות", "ניסיון", "תשובות", "מזהה"];

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
    sh.setRightToLeft(true);
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function clean_(v, max) {
  v = String(v == null ? "" : v).slice(0, max || 200);
  // מניעת נוסחאות בגיליון
  if (/^[=+\-@]/.test(v)) v = "'" + v;
  return v;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const d = JSON.parse(e.postData.contents);
    if (!d || !d.id || !/^\d{7,9}$/.test(String(d.pn)) || !/^ch[1-9]$/.test(String(d.topic))) {
      return json_({ ok: false, error: "bad request" });
    }
    const sh = sheet_();
    // לא לרשום פעמיים את אותה הגשה
    const last = sh.getLastRow();
    if (last > 1) {
      const found = sh.getRange(2, HEADERS.length, last - 1, 1).createTextFinder(String(d.id)).matchEntireCell(true).findNext();
      if (found) return json_({ ok: true, dup: true });
    }
    sh.appendRow([
      new Date(d.ts || Date.now()),
      clean_(d.name, 80),
      "'" + String(d.pn),
      clean_(d.topicName, 60),
      String(d.topic),
      Number(d.score) || 0,
      Number(d.correct) || 0,
      Number(d.total) || 0,
      "'" + (d.wrong || []).map(Number).join(";"),
      Number(d.attempt) || 1,
      clean_((d.answers || []).join("|"), 500),
      clean_(d.id, 40)
    ]);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action !== "results") return json_({ ok: true, service: "suphere" });
  if (p.key !== ADMIN_KEY) return json_({ ok: false, error: "auth" });
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return json_({ ok: true, rows: [] });
  const vals = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
  const rows = vals.map(r => ({
    ts: r[0] instanceof Date ? r[0].toISOString() : String(r[0]),
    name: String(r[1]),
    pn: String(r[2]).replace(/^'/, ""),
    topicName: String(r[3]),
    topic: String(r[4]),
    score: Number(r[5]),
    correct: Number(r[6]),
    total: Number(r[7]),
    wrong: String(r[8]),
    attempt: Number(r[9]) || 1
  }));
  return json_({ ok: true, rows: rows });
}
