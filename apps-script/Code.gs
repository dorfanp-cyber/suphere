/**
 * sUPhere – שרת התוצאות (Google Apps Script) · גרסה 3
 * מדביקים את הקובץ הזה ב: גיליון Google ← תוספים (Extensions) ← Apps Script
 * ומשנים את הסיסמה בשורה הבאה. זו הסיסמה של מסך הבקרה.
 *
 * @OnlyCurrentDoc  (הסקריפט ניגש רק לגיליון הזה ולא לשאר הקבצים בחשבון)
 */
const ADMIN_KEY = "שנו-את-הסיסמה-הזו";

const SHEET_NAME = "תוצאות";
const HEADERS = ["זמן", "שם מלא", "מספר אישי", "נושא", "קוד נושא", "ציון", "תשובות נכונות", "סה\"כ שאלות", "שאלות שגויות", "ניסיון", "תשובות", "מזהה"];
const ARCHIVE_NAME = "ארכיון איפוסים";
const RESETS_NAME = "איפוסים";
const PROG_NAME = "התקדמות";

/* ---------- גיליונות ---------- */
function getSheet_(name, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight("bold");
    sh.setRightToLeft(true);
  }
  return sh;
}
function sheet_() { return getSheet_(SHEET_NAME, HEADERS); }
function archive_() { return getSheet_(ARCHIVE_NAME, HEADERS.concat(["אופס בתאריך"])); }
function resetsSheet_() { return getSheet_(RESETS_NAME, ["זמן", "מספר אישי", "קוד נושא"]); }
function progSheet_() { return getSheet_(PROG_NAME, ["מספר אישי", "שם מלא", "עודכן", "נתונים"]); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function clean_(v, max) {
  v = String(v == null ? "" : v).slice(0, max || 200);
  if (/^[=+\-@]/.test(v)) v = "'" + v;   // מניעת נוסחאות בגיליון
  return v;
}
function iso_(v) { return v instanceof Date ? v.toISOString() : String(v); }
const PN_RE = /^\d{7,9}$/, TOPIC_RE = /^ch[1-9]$/;

/* ---------- התקדמות (לסנכרון בין מכשירים) ---------- */
function progRow_(sh, pn) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const f = sh.getRange(2, 1, last - 1, 1).createTextFinder(pn).matchEntireCell(true).findNext();
  return f ? f.getRow() : 0;
}
function readProg_(sh, row) {
  if (!row) return {};
  try { return JSON.parse(sh.getRange(row, 4).getValue() || "{}") || {}; } catch (e) { return {}; }
}
function writeProg_(sh, row, pn, name, obj) {
  const vals = ["'" + pn, clean_(name, 80), new Date(), JSON.stringify(obj).slice(0, 49000)];
  if (row) {
    if (!name) vals[1] = sh.getRange(row, 2).getValue();
    sh.getRange(row, 1, 1, 4).setValues([vals]);
  } else sh.appendRow(vals);
}
function mergeProgress_(pn, name, incoming) {
  const sh = progSheet_();
  const row = progRow_(sh, pn);
  const cur = readProg_(sh, row);
  Object.keys(incoming || {}).forEach(function (tid) {
    const p = incoming[tid];
    if (!TOPIC_RE.test(tid) || !p || typeof p !== "object") return;
    if (!cur[tid] || (Number(p.upd) || 0) >= (Number(cur[tid].upd) || 0)) cur[tid] = p;
  });
  writeProg_(sh, row, pn, name, cur);
}
// מחיקת התקדמות: אחרי הגשה (רק מה שהתחיל לפני ההגשה) או באיפוס
function dropProgress_(pn, topic, beforeMs) {
  const sh = progSheet_();
  const last = sh.getLastRow();
  if (last < 2) return;
  const vals = sh.getRange(2, 1, last - 1, 4).getValues();
  vals.forEach(function (r, i) {
    const rowPn = String(r[0]).replace(/^'/, "");
    if (pn !== "*" && rowPn !== pn) return;
    let obj = {};
    try { obj = JSON.parse(r[3] || "{}") || {}; } catch (e) { }
    let changed = false;
    Object.keys(obj).forEach(function (tid) {
      if (topic !== "*" && tid !== topic) return;
      if (beforeMs && (Number(obj[tid].start) || 0) > beforeMs) return;
      delete obj[tid]; changed = true;
    });
    if (changed) sh.getRange(i + 2, 4).setValue(JSON.stringify(obj));
  });
}

/* ---------- הגשות ---------- */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const d = JSON.parse(e.postData.contents);
    if (!d || !PN_RE.test(String(d.pn))) return json_({ ok: false, error: "bad request" });

    if (d.type === "progress") {
      mergeProgress_(String(d.pn), d.name, d.progress);
      return json_({ ok: true });
    }

    if (!d.id || !TOPIC_RE.test(String(d.topic))) return json_({ ok: false, error: "bad request" });
    const sh = sheet_();
    const last = sh.getLastRow();
    if (last > 1) {   // לא לרשום פעמיים את אותה הגשה
      const found = sh.getRange(2, HEADERS.length, last - 1, 1).createTextFinder(String(d.id)).matchEntireCell(true).findNext();
      if (found) return json_({ ok: true, dup: true });
    }
    const ts = new Date(d.ts || Date.now());
    sh.appendRow([
      ts,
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
    dropProgress_(String(d.pn), String(d.topic), ts.getTime());
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- קריאה ---------- */
function resultRows_() {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
}

function doGet(e) {
  const p = (e && e.parameter) || {};

  // סנכרון לחניך: הציונים, ההתקדמות והאיפוסים של מספר אישי אחד
  if (p.action === "sync" || p.action === "resets") {
    const pn = String(p.pn || "");
    if (!PN_RE.test(pn)) return json_({ ok: false, error: "bad request" });
    const rs = resetsSheet_();
    const rl = rs.getLastRow();
    const resets = rl < 2 ? [] : rs.getRange(2, 1, rl - 1, 3).getValues()
      .filter(function (r) { const x = String(r[1]).replace(/^'/, ""); return x === pn || x === "*"; })
      .map(function (r) { return { ts: iso_(r[0]), topic: String(r[2]) }; });
    if (p.action === "resets") return json_({ ok: true, resets: resets });
    const results = resultRows_()
      .filter(function (r) { return String(r[2]).replace(/^'/, "") === pn; })
      .map(function (r) { return { ts: iso_(r[0]), topic: String(r[4]), score: Number(r[5]), correct: Number(r[6]), total: Number(r[7]), attempt: Number(r[9]) || 1, answers: String(r[10]) }; });
    const ps = progSheet_();
    return json_({ ok: true, resets: resets, results: results, progress: readProg_(ps, progRow_(ps, pn)) });
  }

  if (p.action !== "results" && p.action !== "reset") return json_({ ok: true, service: "suphere", version: 3 });
  if (p.key !== ADMIN_KEY) return json_({ ok: false, error: "auth" });

  // איפוס: העברת ההגשות לארכיון, מחיקת ההתקדמות ורישום האיפוס לסנכרון במכשירים
  if (p.action === "reset") {
    const pn = String(p.pn || ""), topic = String(p.topic || "");
    if (!(pn === "*" || PN_RE.test(pn)) || !(topic === "*" || TOPIC_RE.test(topic))) return json_({ ok: false, error: "bad request" });
    const lock = LockService.getScriptLock();
    try {
      lock.waitLock(20000);
      const sh = sheet_();
      const rows = resultRows_();
      const now = new Date();
      const keep = [], move = [];
      rows.forEach(function (r) {
        const hit = (pn === "*" || String(r[2]).replace(/^'/, "") === pn) && (topic === "*" || String(r[4]) === topic);
        (hit ? move : keep).push(r);
      });
      const fix = function (r) { const c = r.slice(); c[2] = "'" + String(c[2]).replace(/^'/, ""); c[8] = "'" + String(c[8]).replace(/^'/, ""); return c; };
      if (move.length) {
        const ar = archive_();
        ar.getRange(ar.getLastRow() + 1, 1, move.length, HEADERS.length + 1).setValues(move.map(function (r) { return fix(r).concat([now]); }));
        sh.getRange(2, 1, rows.length, HEADERS.length).clearContent();
        if (keep.length) sh.getRange(2, 1, keep.length, HEADERS.length).setValues(keep.map(fix));
      }
      dropProgress_(pn, topic, 0);
      resetsSheet_().appendRow([now, pn === "*" ? "*" : "'" + pn, topic]);
      return json_({ ok: true, moved: move.length, ts: now.toISOString() });
    } finally {
      lock.releaseLock();
    }
  }

  const rows = resultRows_().map(function (r) {
    return {
      ts: iso_(r[0]),
      name: String(r[1]),
      pn: String(r[2]).replace(/^'/, ""),
      topicName: String(r[3]),
      topic: String(r[4]),
      score: Number(r[5]),
      correct: Number(r[6]),
      total: Number(r[7]),
      wrong: String(r[8]),
      attempt: Number(r[9]) || 1,
      answers: String(r[10]),
      id: String(r[11])
    };
  });
  return json_({ ok: true, rows: rows });
}
