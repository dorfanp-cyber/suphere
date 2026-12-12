/* sUPhere – מבחני מקראות ישראל, הכנה לקצונה */
(function () {
  "use strict";

  const CFG = window.SUPHERE_CONFIG || {};
  const LETTERS = "אבגדהו";
  const TOPICS = [
    { id: "ch1", name: "מקראות פרקים 1-3", ico: "📜" },
    { id: "ch2", name: "מקראות פרקים 4-5", ico: "📜" },
    { id: "ch3", name: "מקראות פרקים 6-7", ico: "📜" },
    { id: "ch4", name: "המנון", ico: "🎵" },
    { id: "ch5", name: "מפה", ico: "🗺️" },
    { id: "ch6", name: "קשר", ico: "📻" },
    { id: "ch7", name: "קליעה", ico: "🎯" },
    { id: "ch8", name: "עזרה ראשונה", ico: "⛑️" },
    { id: "ch9", name: "תחקיר", ico: "📋" }
  ];
  const topicById = id => TOPICS.find(t => t.id === id);
  const questions = id => (window.QDATA && window.QDATA[id]) || [];

  /* ---------- helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const app = $("#app");
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function letterIdx(ch) { return LETTERS.indexOf(ch); }
  function correctSet(q) { return [...q.a].map(letterIdx).sort(); }
  function isMulti(q) { return q.a.length > 1 || /אחת או יותר|\(\d+ תשובות\)|בחר ב-?\d/.test(q.q); }
  function sameSet(a, b) { if (!a || a.length !== b.length) return false; const s = [...a].sort(); return s.every((v, i) => v === b[i]); }
  function scoreClass(s) { return s == null ? "n" : s >= 80 ? "g" : s >= 60 ? "m" : "b"; }
  function scoreColor(s) { return s >= 80 ? "var(--ok)" : s >= 60 ? "var(--gold)" : "var(--bad)"; }
  function fmtDate(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    if (isNaN(d)) return String(ts);
    return d.toLocaleDateString("he-IL", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" });
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function toast(msg) {
    const t = document.createElement("div");
    t.className = "toast"; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }

  /* ---------- storage ---------- */
  const KEY = "suphere_v1";
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  let S = load();
  S.users = S.users || {};      // pn -> {name, results:{topic:[attempts]}, progress:{topic:{answers,flags,idx}}}
  S.queue = S.queue || [];      // submissions waiting to be sent
  S.local = S.local || [];      // all submissions made on this device (used when no SCRIPT_URL)
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }

  function me() { return S.current && S.users[S.current] ? S.users[S.current] : null; }
  function results(u, tid) { return (u.results && u.results[tid]) || []; }
  function lastScore(u, tid) { const r = results(u, tid); return r.length ? r[r.length - 1].score : null; }

  /* ---------- timer ---------- */
  const LIMIT_MS = (Number(CFG.QUIZ_MINUTES) || 60) * 60000;
  const LIMIT_TXT = LIMIT_MS === 3600000 ? "שעה" : Math.round(LIMIT_MS / 60000) + " דקות";
  let TICK = null;
  function stopTick() { if (TICK) { clearInterval(TICK); TICK = null; } }
  function timeLeft(P) { return P && P.start ? P.start + LIMIT_MS - Date.now() : LIMIT_MS; }
  function fmtLeft(ms) {
    ms = Math.max(0, ms);
    const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
  }

  /* ---------- backend ---------- */
  function api(params) {
    const url = new URL(CFG.SCRIPT_URL);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    url.searchParams.set("t", Date.now());
    return url.toString();
  }

  // איפוסים שהמפקדת ביצעה: נמחקות במכשיר התוצאות וההתקדמות שקדמו לאיפוס
  function applyResets(pn, list) {
    const u = S.users[pn];
    if (!u) return false;
    const seen = u.resetSeen || "";
    let changed = false, max = seen;
    list.filter(r => r.ts > seen).forEach(r => {
      const tids = r.topic === "*" ? TOPICS.map(t => t.id) : [r.topic];
      const before = Date.parse(r.ts);
      tids.forEach(tid => {
        const res = u.results && u.results[tid];
        if (res) {
          const keep = res.filter(x => Date.parse(x.ts) >= before);
          if (keep.length !== res.length) changed = true;
          if (keep.length) u.results[tid] = keep; else delete u.results[tid];
        }
        const P = u.progress && u.progress[tid];
        if (P && !(P.start >= before)) { delete u.progress[tid]; changed = true; }
      });
      S.queue = S.queue.filter(q => !(q.pn === pn && tids.includes(q.topic) && Date.parse(q.ts) < before));
      if (r.ts > max) max = r.ts;
    });
    u.resetSeen = max;
    save();
    return changed;
  }
  // התשובות מהשרת נשמרות כטקסט: "א|בג||ד" (שאלה ריקה = לא נענתה)
  function parseAns(str) {
    const o = {};
    String(str || "").split("|").forEach((x, k) => { const v = [...x].map(letterIdx).filter(n => n >= 0); if (v.length) o[k] = v; });
    return o;
  }
  // מיזוג הנתונים מהשרת (ציונים והתקדמות לפי מספר אישי) עם מה שבמכשיר
  function mergeServer(pn, j) {
    const u = S.users[pn];
    if (!u) return false;
    let changed = false;
    u.results = u.results || {};
    u.progress = u.progress || {};
    if (Array.isArray(j.results)) {
      j.results.forEach(r => {
        if (!topicById(r.topic)) return;
        const list = u.results[r.topic] = u.results[r.topic] || [];
        if (list.some(x => Math.abs(Date.parse(x.ts) - Date.parse(r.ts)) < 1500)) return;
        list.push({ score: Number(r.score), correct: Number(r.correct), total: Number(r.total), ts: r.ts, attempt: Number(r.attempt) || 1, answers: parseAns(r.answers) });
        changed = true;
      });
      Object.keys(u.results).forEach(k => {
        u.results[k].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
        if (!u.results[k].length) delete u.results[k];
      });
    }
    const sp = (j.progress && typeof j.progress === "object") ? j.progress : {};
    const lastRes = tid => { const l = results(u, tid); return l.length ? Date.parse(l[l.length - 1].ts) : 0; };
    TOPICS.forEach(({ id }) => {
      const L = u.progress[id], R = sp[id];
      let pick = L;
      if (R && R.answers && (!L || (Number(R.upd) || 0) > (Number(L.upd) || 0))) pick = R;
      if (pick && pick.start && lastRes(id) >= pick.start) pick = null;   // הושלם במכשיר אחר
      if (JSON.stringify(pick || null) !== JSON.stringify(L || null)) {
        changed = true;
        if (pick) u.progress[id] = pick; else delete u.progress[id];
      }
    });
    save();
    return changed;
  }
  let lastSync = 0;
  async function syncState(force) {
    if (!me() || !CFG.SCRIPT_URL || !navigator.onLine) return false;
    if (!force && Date.now() - lastSync < 20000) return false;
    lastSync = Date.now();
    const pn = S.current;
    try {
      await flushQueue();
      const j = await (await fetch(api({ action: "sync", pn }))).json();
      if (!j || !j.ok || !Array.isArray(j.resets)) return false;
      const a = applyResets(pn, j.resets);
      const b = mergeServer(pn, j);
      return a ? "reset" : b ? "merged" : false;
    } catch (e) { return false; }
  }
  // שמירת ההתקדמות בשרת (כמה שניות אחרי כל שינוי), כדי להמשיך ממכשיר אחר
  let pushT = null;
  function markProg(P) {
    P.upd = Date.now();
    save();
    if (!CFG.SCRIPT_URL) return;
    clearTimeout(pushT);
    pushT = setTimeout(pushProgress, 1500);
  }
  async function pushProgress() {
    pushT = null;
    const u = me();
    if (!u || !CFG.SCRIPT_URL || !navigator.onLine) return;
    try {
      await fetch(CFG.SCRIPT_URL, { method: "POST", body: JSON.stringify({ type: "progress", pn: S.current, name: u.name, progress: u.progress || {} }) });
    } catch (e) { }
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden && pushT) { clearTimeout(pushT); pushProgress(); } });

  async function flushQueue() {
    if (!CFG.SCRIPT_URL || !S.queue.length || !navigator.onLine) return;
    const pending = S.queue.slice();
    for (const item of pending) {
      try {
        const res = await fetch(CFG.SCRIPT_URL, { method: "POST", body: JSON.stringify(item) });
        const j = await res.json().catch(() => ({ ok: res.ok }));
        if (j && j.ok) {
          S.queue = S.queue.filter(x => x.id !== item.id);
          save();
        } else break;
      } catch (e) { break; }
    }
  }
  window.addEventListener("online", flushQueue);

  function submitResult(rec) {
    S.local.push(rec);
    if (S.local.length > 2000) S.local = S.local.slice(-2000);
    if (CFG.SCRIPT_URL) S.queue.push(rec);
    save();
    flushQueue();
  }

  /* ---------- top bar ---------- */
  function renderTopbar() {
    const u = me();
    const box = $("#topbarUser");
    if (u && !location.hash.startsWith("#/admin")) {
      box.innerHTML = `<div class="who"><span class="small">שלום,</span><b>${esc(u.name)}</b></div><button class="btn-ghost" id="logoutBtn">יציאה</button>`;
      $("#logoutBtn").onclick = () => {
        confirmBox("יציאה מהאתר", "ההתקדמות שלך שמורה במכשיר הזה. להתנתק?", "יציאה", () => {
          S.current = null; save(); go("#/login");
        });
      };
    } else if (location.hash.startsWith("#/admin") && sessionStorage.getItem("suphere_admin")) {
      box.innerHTML = `<button class="btn-ghost" id="admOut">יציאה ממסך הבקרה</button>`;
      $("#admOut").onclick = () => { sessionStorage.removeItem("suphere_admin"); go("#/login"); };
    } else if (!u && !location.hash.startsWith("#/admin")) {
      box.innerHTML = `<button class="btn-ghost" id="admTop">📊 מסך בקרה</button>`;
      $("#admTop").onclick = () => go("#/admin");
    } else box.innerHTML = "";
  }

  /* ---------- modal ---------- */
  function openModal(html, wide) {
    const m = $("#modal");
    m.innerHTML = `<div class="box ${wide ? "wide" : ""}" role="dialog" aria-modal="true">${html}</div>`;
    m.hidden = false;
    m.onclick = e => { if (e.target === m) closeModal(); };
    return m;
  }
  function closeModal() { const m = $("#modal"); m.hidden = true; m.innerHTML = ""; }
  function confirmBox(title, text, okText, onOk, cancelText = "ביטול") {
    const m = openModal(`<h2>${esc(title)}</h2><p>${text}</p><div class="acts"><button class="btn btn-primary" id="mOk">${esc(okText)}</button><button class="btn btn-light" id="mNo">${esc(cancelText)}</button></div>`);
    $("#mOk", m).onclick = () => { closeModal(); onOk(); };
    $("#mNo", m).onclick = closeModal;
  }

  /* ---------- router ---------- */
  function go(h) { if (location.hash === h) route(); else location.hash = h; }
  window.addEventListener("hashchange", route);

  function route() {
    stopTick();
    closeModal();
    document.body.style.overflow = "";
    const h = location.hash || "#/login";
    const [, page, arg] = h.split("/");
    if (page === "admin") { renderAdmin(); renderTopbar(); window.scrollTo(0, 0); return; }
    if (!me()) { if (page !== "login") { location.hash = "#/login"; return; } }
    if (page === "login" && me()) { location.hash = "#/home"; return; }
    if (page === "login") renderLogin();
    else if (page === "home") renderHome();
    else if (page === "quiz" && topicById(arg)) renderQuiz(arg);
    else if (page === "result" && topicById(arg)) renderResult(arg);
    else if (page === "summary") renderSummary();
    else { location.hash = me() ? "#/home" : "#/login"; return; }
    renderTopbar();
    window.scrollTo(0, 0);
  }

  /* ---------- login / cover ---------- */
  function renderLogin() {
    const rules = [
      `לכל שאלון מוקצה פרק זמן של ${LIMIT_TXT} (טיימר יפתח ברגע שתפתח את השאלון).`,
      "לא ניתן לעצור את השאלון באמצע ולכן אתם חייבים להתחיל ולסיים באותה עת כל שאלון.",
      "שאלה שאתם לא יודעים, אנו ממליצים לכם לנחש את התשובה ההגיונית ביותר.",
      "שימו לב לענות על כל השאלות.",
      "יש לכם את האופציה לסמן שאלות שאתם לא יודעים ולחזור אליהם.",
      "אין עזרה של הסגל במהלך המבחן."
    ];
    app.innerHTML = `
    <section class="portal">
      <div class="portal-head">
        <span class="kicker">⭐ הכנה לקצונה - מערך ספיר</span>
        <h1 class="portal-title">ברוכים הבאים לפורטל מקראות ישראל במסגרת הכנה לקצונה <span class="name-chip">s<span class="up">UP</span>here</span></h1>
      </div>
      <div class="card brief">
        <p class="lead">לפניכם <b>9 פרקים</b> בהם תבחנו בדומה למבחנים שיהיו לכם בהכנה החילית או ברף 0 בבה"ד 1.</p>
        <h3>מספר דגשים:</h3>
        <ol class="rules">${rules.map((r, i) => `<li><span class="num">${i + 1}</span><span>${esc(r)}</span></li>`).join("")}</ol>
        <div class="signoff">שיהיה לכם בהצלחה<br>סגל ההכנה</div>
      </div>
      <div class="card spirit">
        <div><span class="pill pill-gray">רוח המפקד</span><div class="quote">"ממני תראו וכן תעשו"</div></div>
        <img src="img/officer.jpg" alt="ציור של קצין מצדיע">
      </div>
      <form class="card login" id="loginForm" novalidate>
        <div class="login-ico" aria-hidden="true">🎖️</div>
        <h2>כניסת חניך/ה</h2>
        <p class="muted" style="margin:0">הזינו פרטים אישיים כדי להתחיל או להמשיך תרגול</p>
        <div class="field">
          <label for="fName">שם מלא</label>
          <input id="fName" autocomplete="name" placeholder="לדוגמה: ישראל ישראלי" required>
          <div class="err" id="eName"></div>
        </div>
        <div class="field">
          <label for="fPn">מספר אישי (7 ספרות)</label>
          <input id="fPn" inputmode="numeric" pattern="[0-9]*" maxlength="9" placeholder="לדוגמה: 8765432" autocomplete="off" required>
          <div class="err" id="ePn"></div>
        </div>
        <button class="btn btn-dark btn-block" type="submit">כניסה לשאלונים ←</button>
        <div class="login-foot">
          <span class="small muted">📱 מותאם לאייפון ולמחשב</span>
          <button type="button" class="linkbtn" id="adminLink">מסך בקרה לסגל ←</button>
        </div>
      </form>
    </section>`;
    $("#adminLink").onclick = () => go("#/admin");
    $("#fPn").addEventListener("input", e => { e.target.value = e.target.value.replace(/\D/g, ""); });
    $("#loginForm").onsubmit = e => {
      e.preventDefault();
      const name = $("#fName").value.trim().replace(/\s+/g, " ");
      const pn = $("#fPn").value.trim();
      let ok = true;
      $("#eName").textContent = ""; $("#ePn").textContent = "";
      if (name.length < 4 || name.split(" ").length < 2) { $("#eName").textContent = "נא להזין שם פרטי ושם משפחה"; ok = false; }
      if (!/^\d{7,9}$/.test(pn)) { $("#ePn").textContent = "מספר אישי צריך להכיל 7 ספרות"; ok = false; }
      if (!ok) return;
      const existing = S.users[pn];
      if (existing && existing.name !== name) {
        confirmBox("מספר אישי מוכר", `המספר האישי הזה כבר נרשם במכשיר הזה בשם <b>${esc(existing.name)}</b>. להמשיך עם השם החדש?`, "המשך", () => doLogin(pn, name));
        return;
      }
      doLogin(pn, name);
    };
  }
  function doLogin(pn, name) {
    S.users[pn] = S.users[pn] || { results: {}, progress: {} };
    S.users[pn].name = name;
    S.current = pn;
    save();
    lastSync = 0;
    go("#/home");
  }

  // ציון שאלון (גם בהגשה רגילה וגם כשנגמר הזמן)
  function gradeTopic(u, tid, P, timeUp) {
    const t = topicById(tid), qs = questions(tid);
    let correct = 0; const wrong = []; const answers = [];
    qs.forEach((q, k) => {
      const sel = (P.answers[k] || []).slice().sort();
      answers.push(sel.map(x => LETTERS[x]).join(""));
      if (sameSet(sel, correctSet(q))) correct++; else wrong.push(k + 1);
    });
    const score = Math.round((correct / qs.length) * 100);
    const attempt = results(u, tid).length + 1;
    const ts = new Date().toISOString();
    const rec = { id: uid(), ts, name: u.name, pn: S.current, topic: tid, topicName: t.name, score, correct, total: qs.length, wrong, answers, attempt };
    u.results = u.results || {};
    (u.results[tid] = u.results[tid] || []).push({ score, correct, total: qs.length, ts, answers: P.answers, attempt, timeUp: !!timeUp });
    delete u.progress[tid];
    save();
    submitResult(rec);
  }

  // שאלונים שהזמן שלהם עבר בזמן שהחניך לא היה בהם מוגשים אוטומטית
  function expireOverdue(u) {
    let n = 0;
    TOPICS.forEach(t => {
      const P = u.progress && u.progress[t.id];
      if (P && P.start && timeLeft(P) <= 0) { gradeTopic(u, t.id, P, true); n++; }
    });
    return n;
  }

  /* ---------- home ---------- */
  function renderHome() {
    const u = me();
    const expired = expireOverdue(u);
    if (expired) toast(expired > 1 ? "הזמן הסתיים – השאלונים הוגשו אוטומטית" : "הזמן הסתיים – השאלון הוגש אוטומטית");
    syncState().then(changed => {
      if (changed && location.hash === "#/home") { renderHome(); if (changed === "reset") toast("ההתקדמות אופסה על ידי סגל ההכנה"); }
    });
    const doneCount = TOPICS.filter(t => results(u, t.id).length).length;
    const first = u.name.split(" ")[0];
    app.innerHTML = `
      <div class="welcome">
        <div>
          <h1>היי ${esc(first)}, בואו נתחיל 👋</h1>
          <div class="muted">בחרו נושא. לכל שאלון ${LIMIT_TXT}, והטיימר ממשיך לרוץ גם אם יוצאים מהשאלון.</div>
        </div>
        <div class="overall">
          <div><b>${doneCount}/9</b> <span class="small muted">נושאים הושלמו</span></div>
          <div class="bar"><i style="width:${(doneCount / 9) * 100}%"></i></div>
        </div>
      </div>
      <div class="topics">
        ${TOPICS.map((t, i) => {
          const sc = lastScore(u, t.id);
          const prog = u.progress && u.progress[t.id];
          const answered = prog ? Object.keys(prog.answers || {}).length : 0;
          const n = questions(t.id).length;
          let status;
          if (sc != null) status = `<span class="score" style="color:${scoreColor(sc)}">${sc}</span>`;
          else if (prog && prog.start) status = `<span class="pill pill-prog">⏱ בתהליך · נותרו ${Math.max(1, Math.ceil(timeLeft(prog) / 60000))} דק'</span>`;
          else if (answered) status = `<span class="pill pill-prog">בתהליך · ${answered}/${n}</span>`;
          else status = `<span class="pill pill-gray">טרם התחיל</span>`;
          return `<button class="topic ${sc != null ? "done" : ""}" data-t="${t.id}">
            <div class="t-top"><div class="ico">${sc != null ? "✅" : t.ico}</div>
              <div><div class="t-num">נושא ${i + 1} · ${n} שאלות</div><div class="t-name">${esc(t.name)}</div></div></div>
            <div class="t-foot"><span class="small muted">${sc != null ? (CFG.ALLOW_RETAKE ? "לחצו לצפייה / תרגול נוסף" : "הושלם") : prog && prog.start ? "לחצו להמשך" : "לחצו להתחלה"}</span>${status}</div>
          </button>`;
        }).join("")}
      </div>
      <div class="summary-cta ${doneCount === 9 ? "" : "locked"}">
        <div><b style="font-size:18px">מסך סיכום אישי</b><div class="small" style="opacity:.8">${doneCount === 9 ? "סיימת את כל הנושאים! כל הכבוד 🎉" : `נפתח לאחר השלמת כל 9 הנושאים (נותרו ${9 - doneCount})`}</div></div>
        <button class="btn ${doneCount === 9 ? "btn-primary" : "btn-light"}" id="sumBtn" ${doneCount === 9 ? "" : "disabled"}>לצפייה בסיכום</button>
      </div>`;
    app.querySelectorAll(".topic").forEach(b => b.onclick = () => {
      const tid = b.dataset.t;
      if (lastScore(u, tid) != null) go("#/result/" + tid);
      else if (u.progress && u.progress[tid] && u.progress[tid].start) go("#/quiz/" + tid);
      else startQuiz(tid);
    });
    $("#sumBtn").onclick = () => go("#/summary");
  }

  /* ---------- quiz ---------- */
  function startQuiz(tid, retake) {
    const t = topicById(tid);
    confirmBox(retake ? "תרגול נוסף" : "פתיחת השאלון",
      `<b>${esc(t.name)}</b> · ${questions(tid).length} שאלות<br>לשאלון מוקצה ${LIMIT_TXT}. הטיימר מתחיל עכשיו ולא נעצר, גם אם יוצאים מהשאלון. בסוף הזמן השאלון מוגש אוטומטית.${retake ? "<br>הציון הקודם נשמר, והניסיון החדש יירשם גם הוא." : ""}`,
      "התחלה ⏱", () => go("#/quiz/" + tid));
  }

  function renderQuiz(tid) {
    const u = me();
    const t = topicById(tid);
    const qs = questions(tid);
    if (lastScore(u, tid) != null && !CFG.ALLOW_RETAKE) { go("#/result/" + tid); return; }
    u.progress = u.progress || {};
    // שמירת התקדמות לפי מספר שאלה: אם מספר השאלות בנושא השתנה, מתחילים מחדש
    if (u.progress[tid] && u.progress[tid].n != null && u.progress[tid].n !== qs.length) delete u.progress[tid];
    if (u.progress[tid] && u.progress[tid].n == null && tid === "ch9") delete u.progress[tid];
    if (u.progress[tid] && u.progress[tid].start && timeLeft(u.progress[tid]) <= 0) {
      gradeTopic(u, tid, u.progress[tid], true);
      go("#/result/" + tid + "/new");
      return;
    }
    const P = u.progress[tid] = u.progress[tid] || { answers: {}, flags: [], idx: 0 };
    P.n = qs.length;
    if (!P.start) { P.start = Date.now(); markProg(P); }
    if (P.idx >= qs.length) P.idx = 0;
    save();
    syncState().then(changed => {
      if (changed && location.hash === "#/quiz/" + tid) route();
    });

    app.innerHTML = `
      <div class="quiz-head">
        <button class="btn btn-light back" id="backBtn" aria-label="חזרה לנושאים">→<span class="lbl"> לנושאים</span></button>
        <h1>${t.ico} ${esc(t.name)}</h1>
        <div class="timer" id="timer" role="timer" aria-label="זמן שנותר">⏱ <b id="tLeft">${fmtLeft(timeLeft(P))}</b></div>
        <div class="progress-wrap">
          <div class="progress-row"><span id="progTxt"></span><span id="flagTxt" class="muted"></span></div>
          <div class="bar"><i id="progBar"></i></div>
        </div>
      </div>
      <div class="quiz">
        <section class="card qcard" id="qcard"></section>
        <aside class="card side" id="side">
          <h3><span>מפת שאלות</span><button class="linkbtn map-toggle" id="closeMap">סגירה ✕</button></h3>
          <div class="grid" id="grid"></div>
          <div class="legend">
            <span><i></i> לא נענתה</span>
            <span><i class="a"></i> נענתה</span>
            <span><i class="f"></i> מסומנת לחזרה</span>
          </div>
          <button class="btn btn-dark btn-block" id="finishSide">סיום והגשה</button>
        </aside>
      </div>`;

    const render = () => {
      const i = P.idx, q = qs[i];
      const sel = P.answers[i] || [];
      const multi = isMulti(q);
      const flagged = P.flags.includes(i);
      const answeredCount = Object.keys(P.answers).filter(k => (P.answers[k] || []).length).length;
      $("#progTxt").textContent = `נענו ${answeredCount} מתוך ${qs.length}`;
      $("#flagTxt").textContent = P.flags.length ? `🚩 ${P.flags.length} לחזרה` : "";
      $("#progBar").style.width = (answeredCount / qs.length) * 100 + "%";

      $("#qcard").innerHTML = `
        <div class="qnum"><span class="n">שאלה ${i + 1} מתוך ${qs.length}</span>
          <button class="linkbtn map-toggle" id="openMap">🗺️ מפת שאלות</button></div>
        <div class="qtext">${esc(q.q)}</div>
        ${multi ? `<div class="qhint">ניתן לסמן יותר מתשובה אחת</div>` : ""}
        <div class="opts" role="${multi ? "group" : "radiogroup"}">
          ${q.o.map((o, k) => `<button class="opt ${multi ? "multi" : ""} ${sel.includes(k) ? "sel" : ""}" data-k="${k}" role="${multi ? "checkbox" : "radio"}" aria-checked="${sel.includes(k)}">
            <span class="letter">${LETTERS[k]}</span><span class="otext">${esc(o)}</span></button>`).join("")}
        </div>
        <div class="qnav">
          <button class="btn btn-light" id="prevBtn" ${i === 0 ? "disabled" : ""}>→ הקודמת</button>
          <div class="mid"><button class="btn btn-flag ${flagged ? "on" : ""}" id="flagBtn" aria-label="סימון לחזרה">🚩<span class="lbl"> ${flagged ? "מסומנת לחזרה" : "סמן לחזרה"}</span></button></div>
          ${i < qs.length - 1 ? `<button class="btn btn-primary" id="nextBtn">הבאה ←</button>` : `<button class="btn btn-dark" id="finishBtn">סיום והגשה ✓</button>`}
        </div>`;

      $("#grid").innerHTML = qs.map((_, k) => {
        const a = (P.answers[k] || []).length;
        return `<button class="cell ${a ? "ans" : ""} ${P.flags.includes(k) ? "flag" : ""} ${k === i ? "cur" : ""}" data-k="${k}" aria-label="שאלה ${k + 1}">${k + 1}</button>`;
      }).join("");

      $("#qcard").querySelectorAll(".opt").forEach(b => b.onclick = () => {
        const k = +b.dataset.k;
        let cur = (P.answers[i] || []).slice();
        if (multi) cur = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k];
        else cur = [k];
        if (cur.length) P.answers[i] = cur; else delete P.answers[i];
        markProg(P); render();
      });
      $("#prevBtn").onclick = () => { P.idx = Math.max(0, i - 1); markProg(P); render(); scrollQ(); };
      const nb = $("#nextBtn"); if (nb) nb.onclick = () => { P.idx = i + 1; markProg(P); render(); scrollQ(); };
      const fb = $("#finishBtn"); if (fb) fb.onclick = finish;
      $("#flagBtn").onclick = () => {
        P.flags = flagged ? P.flags.filter(x => x !== i) : [...P.flags, i];
        markProg(P); render();
      };
      $("#openMap").onclick = openMap;
      $("#grid").querySelectorAll(".cell").forEach(c => c.onclick = () => { P.idx = +c.dataset.k; markProg(P); closeMap(); render(); scrollQ(); });
    };
    const scrollQ = () => { if (window.innerWidth <= 760) window.scrollTo({ top: 0, behavior: "smooth" }); };
    let scrim = null;
    const openMap = () => {
      $("#side").classList.add("open");
      scrim = document.createElement("div"); scrim.className = "scrim"; scrim.onclick = closeMap;
      document.body.appendChild(scrim);
    };
    const closeMap = () => { $("#side").classList.remove("open"); if (scrim) { scrim.remove(); scrim = null; } };
    $("#closeMap").onclick = closeMap;
    $("#backBtn").onclick = () => go("#/home");
    $("#finishSide").onclick = () => { closeMap(); finish(); };

    function finish() {
      const unanswered = qs.map((_, k) => k).filter(k => !(P.answers[k] || []).length);
      const flags = P.flags.slice().sort((a, b) => a - b);
      let msg = "";
      if (unanswered.length) msg += `<p>⚠️ <b>${unanswered.length}</b> שאלות לא נענו: ${unanswered.map(k => k + 1).join(", ")}. שאלה שלא נענתה נחשבת כשגויה.</p>`;
      if (flags.length) msg += `<p>🚩 <b>${flags.length}</b> שאלות מסומנות לחזרה: ${flags.map(k => k + 1).join(", ")}.</p>`;
      if (!msg) msg = "<p>ענית על כל השאלות. להגיש את השאלון?</p>";
      else msg += "<p>להגיש בכל זאת?</p>";
      const m = openModal(`<h2>הגשת השאלון</h2>${msg}<div class="acts">
        <button class="btn btn-primary" id="mOk">הגשה</button>
        ${unanswered.length || flags.length ? `<button class="btn btn-light" id="mGo">חזרה ל${unanswered.length ? "שאלה שלא נענתה" : "שאלה מסומנת"}</button>` : ""}
        <button class="btn btn-light" id="mNo">ביטול</button></div>`);
      $("#mOk", m).onclick = () => { closeModal(); grade(); };
      $("#mNo", m).onclick = closeModal;
      const g = $("#mGo", m);
      if (g) g.onclick = () => { closeModal(); P.idx = unanswered.length ? unanswered[0] : flags[0]; markProg(P); render(); scrollQ(); };
    }

    function grade(timeUp) {
      stopTick();
      gradeTopic(u, tid, P, timeUp);
      go("#/result/" + tid + "/new");
    }

    const tick = () => {
      const left = timeLeft(P);
      const el = $("#tLeft");
      if (!el) { stopTick(); return; }
      el.textContent = fmtLeft(left);
      $("#timer").classList.toggle("warn", left <= 5 * 60000);
      if (left <= 0) { closeModal(); closeMap(); grade(true); }
    };
    TICK = setInterval(tick, 1000);
    tick();
    render();
  }

  // סקירת שאלון: מה סומן מול התשובה הנכונה (גם לחניך וגם למסך הבקרה)
  function reviewHTML(qs, ans, you) {
    return `<div class="review">${qs.map((q, k) => {
      const sel = ans[k] || [];
      const cs = correctSet(q);
      const good = sameSet(sel.slice().sort(), cs);
      return `<div class="rv ${good ? "good" : "wrong"}">
        <div class="rq">${good ? "✅" : "❌"} ${k + 1}. ${esc(q.q)}</div>
        ${q.o.map((o, j) => {
          const isC = cs.includes(j), isS = sel.includes(j);
          const cls = isC ? "correct" : isS ? "chosen-wrong" : "";
          const tag = isC && isS ? "✓ " + you : isC ? "התשובה הנכונה" : isS ? you : "";
          return `<div class="ro ${cls}"><b>${LETTERS[j]}.</b> <span>${esc(o)}</span>${tag ? `<span class="tag">${tag}</span>` : ""}</div>`;
        }).join("")}
        ${!sel.length ? `<div class="small" style="color:var(--bad);margin-top:4px">לא נענתה</div>` : ""}
      </div>`;
    }).join("")}</div>`;
  }
  // תשובות של הגשה: מערך אותיות (במכשיר) או טקסט "א|בג||ד" (מהגיליון)
  function answersOf(row) {
    if (Array.isArray(row.answers)) return parseAns(row.answers.join("|"));
    if (typeof row.answers === "string" && row.answers !== "undefined") return parseAns(row.answers);
    return null;
  }

  /* ---------- result ---------- */
  function renderResult(tid) {
    const u = me();
    const t = topicById(tid);
    const qs = questions(tid);
    const list = results(u, tid);
    if (!list.length) { go("#/quiz/" + tid); return; }
    const r = list[list.length - 1];
    const isNew = location.hash.endsWith("/new");
    const done = TOPICS.filter(x => results(u, x.id).length).length;
    const nextTopic = TOPICS.find(x => !results(u, x.id).length);
    const msg = r.score >= 90 ? "מצוין! 🏆" : r.score >= 80 ? "כל הכבוד! 👏" : r.score >= 60 ? "לא רע – עוד קצת תרגול 💪" : "כדאי לחזור על החומר ולנסות שוב 📚";
    app.innerHTML = `
      <div class="result">
        <div class="card">
          <div class="result-top">
            <div class="ring" style="--p:${r.score};--c:${scoreColor(r.score)}"><div><div><b>${r.score}</b><br><span>ציון</span></div></div></div>
            <div style="flex:1;min-width:220px">
              <div class="muted small">${t.ico} ${esc(t.name)}${list.length > 1 ? ` · ניסיון ${list.length}` : ""}</div>
              <h1 style="font-size:28px;margin-top:4px">${isNew ? msg : "הציון שלך בנושא"}</h1>
              ${r.timeUp ? `<div class="notice" style="margin:6px 0">⏱ הזמן הסתיים, והשאלון הוגש אוטומטית עם התשובות שסומנו עד אז.</div>` : ""}
              <div>ענית נכון על <b>${r.correct}</b> מתוך <b>${r.total}</b> שאלות.</div>
              ${list.length > 1 ? `<div class="small muted" style="margin-top:4px">ניסיונות קודמים: ${list.slice(0, -1).map(x => x.score).join(" · ")}</div>` : ""}
              <div class="small muted" style="margin-top:4px">${done}/9 נושאים הושלמו</div>
            </div>
          </div>
          <div class="result-actions no-print">
            ${done === 9 ? `<button class="btn btn-primary" id="toSum">למסך הסיכום 🎉</button>` : nextTopic ? `<button class="btn btn-primary" id="toNext">לנושא הבא: ${esc(nextTopic.name)} ←</button>` : ""}
            <button class="btn btn-light" id="toHome">לכל הנושאים</button>
            ${CFG.ALLOW_RETAKE ? `<button class="btn btn-light" id="retake">↻ תרגול נוסף</button>` : ""}
          </div>
        </div>
        ${CFG.SHOW_ANSWERS_AFTER ? `<h2 style="margin:22px 0 4px;font-size:20px">סקירת תשובות</h2>
        <div class="small muted">ירוק – התשובה הנכונה · אדום – תשובה שסימנת ואינה נכונה</div>
        ${reviewHTML(qs, r.answers || {}, "סימנת")}` : ""}
      </div>`;
    const b1 = $("#toSum"); if (b1) b1.onclick = () => go("#/summary");
    const b2 = $("#toNext"); if (b2) b2.onclick = () => go("#/quiz/" + nextTopic.id);
    $("#toHome").onclick = () => go("#/home");
    const rt = $("#retake");
    if (rt) rt.onclick = () => startQuiz(tid, true);
  }

  /* ---------- summary ---------- */
  function renderSummary() {
    const u = me();
    const done = TOPICS.filter(t => results(u, t.id).length);
    if (done.length < 9) { go("#/home"); return; }
    const scores = TOPICS.map(t => lastScore(u, t.id));
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const best = TOPICS[scores.indexOf(Math.max(...scores))];
    const worst = TOPICS[scores.indexOf(Math.min(...scores))];
    app.innerHTML = `
      <div class="card cert">
        <div class="cert-head">
          <img src="img/bahad1.jpg" alt=""><img src="img/sapir.jpg" alt="" style="object-position:50% 12%">
          <div><div class="small" style="opacity:.8">סיכום מבחני מקראות ישראל · s<span class="up">UP</span>here</div>
          <h1>${esc(u.name)}</h1><div class="small" style="opacity:.8">מ.א ${esc(S.current)}</div></div>
        </div>
        <div class="cert-body">
          <div class="cert-avg">
            <div class="ring" style="--p:${avg};--c:${scoreColor(avg)}"><div><div><b>${avg}</b><br><span>ממוצע</span></div></div></div>
            <div style="flex:1;min-width:220px">
              <h2 style="font-size:24px">סיימת את כל 9 הנושאים! 🎉</h2>
              <div>הנושא החזק ביותר: <b>${esc(best.name)}</b></div>
              <div>כדאי לחזק: <b>${esc(worst.name)}</b></div>
              <div class="small muted" style="margin-top:6px">הציונים נשלחו למפקדת הקורס.</div>
            </div>
          </div>
          <table class="scores">
            <thead><tr><th>נושא</th><th></th><th>ציון</th></tr></thead>
            <tbody>${TOPICS.map((t, i) => `<tr>
              <td>${t.ico} ${esc(t.name)}<div class="small muted">${results(u, t.id).length > 1 ? results(u, t.id).length + " ניסיונות" : ""}</div></td>
              <td style="width:40%"><div class="mini-bar"><i style="width:${scores[i]}%;background:${scoreColor(scores[i])}"></i></div></td>
              <td class="s" style="color:${scoreColor(scores[i])}">${scores[i]}</td></tr>`).join("")}</tbody>
          </table>
          <div class="result-actions no-print">
            <button class="btn btn-light" id="toHome">לכל הנושאים</button>
            <button class="btn btn-light" id="print">🖨️ הדפסה / שמירה כ-PDF</button>
          </div>
        </div>
      </div>`;
    $("#toHome").onclick = () => go("#/home");
    $("#print").onclick = () => window.print();
  }

  /* ---------- admin ---------- */
  let ADM = { rows: null, tab: "table", sort: { key: "name", dir: 1 }, q: "", missTopic: "ch1" };

  function renderAdmin() {
    const key = sessionStorage.getItem("suphere_admin");
    if (!key) return renderAdminLogin();
    app.innerHTML = `<div class="card" style="text-align:center;padding:40px">טוען נתונים…</div>`;
    loadRows(key).then(rows => {
      if (rows === "auth") { sessionStorage.removeItem("suphere_admin"); renderAdminLogin("סיסמה שגויה"); renderTopbar(); return; }
      ADM.rows = rows;
      drawAdmin();
    }).catch(err => {
      app.innerHTML = `<div class="card"><h2>לא ניתן לטעון את הנתונים</h2><p class="muted">${esc(err.message || err)}</p><button class="btn btn-primary" id="retry">נסו שוב</button></div>`;
      $("#retry").onclick = renderAdmin;
    });
  }

  function renderAdminLogin(err) {
    app.innerHTML = `
      <form class="card" id="admForm" style="max-width:440px;margin:40px auto">
        <div style="display:flex;gap:10px;align-items:center;margin-bottom:10px">
          <img src="img/bahad1.jpg" alt="" class="logo-round"><img src="img/sapir.jpg" alt="" class="logo-round logo-sapir">
        </div>
        <h2>מסך בקרה – מפקדת</h2>
        <p class="muted" style="margin:0">דוח הציונים של כל החניכים.</p>
        <div class="field"><label for="admPw">סיסמת מסך הבקרה</label><input id="admPw" type="password" autocomplete="current-password"><div class="err">${esc(err || "")}</div></div>
        <button class="btn btn-dark btn-block" type="submit">כניסה</button>
        ${!CFG.SCRIPT_URL ? `<p class="notice" style="margin-top:14px">מצב בדיקה: עדיין לא חובר גיליון Google, ולכן יוצגו רק תוצאות שנשמרו במכשיר הזה. בינתיים כל סיסמה תתקבל.</p>` : ""}
        <button type="button" class="linkbtn" id="toLogin">→ חזרה לכניסת חניכים</button>
      </form>`;
    $("#toLogin").onclick = () => go("#/login");
    $("#admForm").onsubmit = e => {
      e.preventDefault();
      const pw = $("#admPw").value.trim();
      if (!pw) return;
      sessionStorage.setItem("suphere_admin", pw);
      renderAdmin(); renderTopbar();
    };
  }

  async function loadRows(key) {
    if (!CFG.SCRIPT_URL) return S.local.map(r => ({ ...r }));
    const res = await fetch(api({ action: "results", key }));
    const j = await res.json();
    if (!j.ok && j.error === "auth") return "auth";
    if (!j.ok) throw new Error(j.error || "שגיאה בשרת");
    return j.rows.map(r => ({ ...r, pn: String(r.pn), score: Number(r.score), correct: Number(r.correct), total: Number(r.total), attempt: Number(r.attempt) || 1, wrong: typeof r.wrong === "string" ? r.wrong.replace(/'/g, "").split(/[,;\s]+/).filter(Boolean).map(Number) : (r.wrong || []) }));
  }

  function aggregate(rows) {
    const by = {};
    rows.slice().sort((a, b) => new Date(a.ts) - new Date(b.ts)).forEach(r => {
      const p = by[r.pn] = by[r.pn] || { pn: r.pn, name: r.name, topics: {}, last: r.ts };
      p.name = r.name; p.last = r.ts;
      (p.topics[r.topic] = p.topics[r.topic] || []).push(r);
    });
    return Object.values(by).map(p => {
      const latest = TOPICS.map(t => p.topics[t.id] ? p.topics[t.id][p.topics[t.id].length - 1].score : null);
      const got = latest.filter(x => x != null);
      return { ...p, latest, done: got.length, avg: got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : null };
    });
  }

  function drawAdmin() {
    const people = aggregate(ADM.rows);
    const total = people.length;
    const finished = people.filter(p => p.done === 9).length;
    const avgs = people.filter(p => p.avg != null).map(p => p.avg);
    const overall = avgs.length ? Math.round(avgs.reduce((a, b) => a + b, 0) / avgs.length) : "–";
    const pending = S.queue.length;
    app.innerHTML = `
      <div class="admin-head">
        <div><h1 style="font-size:26px">מסך בקרה – דוח ציוני חניכים</h1>
        <div class="muted small">עודכן ${fmtDate(new Date())}${CFG.SCRIPT_URL ? " · מקור: גיליון Google" : " · מצב בדיקה: נתוני המכשיר הזה בלבד"}</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-light" id="refresh">↻ רענון</button>
          <button class="btn btn-primary" id="csv">⬇ ייצוא לאקסל</button>
          <button class="btn btn-danger" id="resetAll">⟲ איפוס כללי</button>
        </div>
      </div>
      ${!CFG.SCRIPT_URL ? `<div class="notice">האתר עדיין לא מחובר לגיליון Google, ולכן מוצגות רק תוצאות שהוגשו מהמכשיר הזה. אחרי החיבור (ראו קובץ ההוראות) יוצגו כאן התוצאות של כל החניכים מכל המכשירים.</div>` : ""}
      ${pending ? `<div class="notice">${pending} הגשות מהמכשיר הזה ממתינות לשליחה.</div>` : ""}
      <div class="kpis">
        <div class="kpi"><b>${total}</b><span>חניכים שהגישו</span></div>
        <div class="kpi"><b>${finished}</b><span>סיימו את כל 9 הנושאים</span></div>
        <div class="kpi"><b>${overall}</b><span>ממוצע כללי</span></div>
        <div class="kpi"><b>${ADM.rows.length}</b><span>הגשות בסך הכל</span></div>
      </div>
      <div class="tabs">
        <button class="tab ${ADM.tab === "table" ? "on" : ""}" data-tab="table">ציונים לפי חניך</button>
        <button class="tab ${ADM.tab === "miss" ? "on" : ""}" data-tab="miss">שאלות קשות</button>
      </div>
      <div id="admBody"></div>`;
    $("#refresh").onclick = renderAdmin;
    $("#csv").onclick = () => exportCSV(people);
    $("#resetAll").onclick = resetAllDialog;
    app.querySelectorAll(".tab").forEach(b => b.onclick = () => { ADM.tab = b.dataset.tab; drawAdmin(); });
    if (ADM.tab === "table") drawTable(people); else drawMiss();
  }

  function drawTable(people) {
    const body = $("#admBody");
    const cols = [{ k: "name", l: "שם מלא", cls: "l" }, { k: "pn", l: "מספר אישי", cls: "l" }]
      .concat(TOPICS.map((t, i) => ({ k: "t" + i, l: t.name.replace("מקראות פרקים", "מקראות") })))
      .concat([{ k: "avg", l: "ממוצע" }, { k: "done", l: "הושלמו" }, { k: "last", l: "פעילות אחרונה" }]);
    const val = (p, k) => k.startsWith("t") && k.length === 2 ? p.latest[+k[1]] : p[k];
    body.innerHTML = `
      <div class="toolbar"><input id="search" placeholder="חיפוש לפי שם או מספר אישי…" value="${esc(ADM.q)}"><span class="small muted">לחיצה על כותרת – מיון · לחיצה על שורה – פירוט</span></div>
      <div class="table-wrap"><table class="rtable">
        <thead><tr>${cols.map(c => `<th class="${c.cls || ""}" data-k="${c.k}">${esc(c.l)}${ADM.sort.key === c.k ? (ADM.sort.dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead>
        <tbody id="tb"></tbody><tfoot id="tf"></tfoot>
      </table></div>`;
    const draw = () => {
      const q = ADM.q.trim();
      let list = people.filter(p => !q || p.name.includes(q) || p.pn.includes(q));
      const { key, dir } = ADM.sort;
      list.sort((a, b) => {
        let x = val(a, key), y = val(b, key);
        if (x == null) return 1; if (y == null) return -1;
        if (key === "last") { x = new Date(x); y = new Date(y); }
        return (x > y ? 1 : x < y ? -1 : 0) * dir;
      });
      $("#tb").innerHTML = list.length ? list.map(p => `<tr data-pn="${esc(p.pn)}">
        <td class="l"><b>${esc(p.name)}</b></td><td class="l">${esc(p.pn)}</td>
        ${p.latest.map((s, i) => { const n = (p.topics[TOPICS[i].id] || []).length; return `<td><span class="sc ${scoreClass(s)}">${s == null ? "–" : s}${n > 1 ? `<small> ×${n}</small>` : ""}</span></td>`; }).join("")}
        <td><span class="sc ${scoreClass(p.avg)}">${p.avg == null ? "–" : p.avg}</span></td>
        <td>${p.done}/9</td><td class="small muted">${fmtDate(p.last)}</td></tr>`).join("")
        : `<tr><td colspan="${cols.length}" style="padding:30px" class="muted">${people.length ? "לא נמצאו תוצאות" : "עדיין אין הגשות. ברגע שחניכים יסיימו שאלונים, הציונים יופיעו כאן."}</td></tr>`;
      if (list.length) {
        const colAvg = TOPICS.map((_, i) => { const v = list.map(p => p.latest[i]).filter(x => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; });
        $("#tf").innerHTML = `<tr><td class="l" colspan="2">ממוצע לנושא</td>${colAvg.map(s => `<td><span class="sc ${scoreClass(s)}">${s == null ? "–" : s}</span></td>`).join("")}<td colspan="3"></td></tr>`;
      } else $("#tf").innerHTML = "";
      $("#tb").querySelectorAll("tr[data-pn]").forEach(tr => tr.onclick = () => personDetail(people.find(p => p.pn === tr.dataset.pn)));
    };
    $("#search").oninput = e => { ADM.q = e.target.value; draw(); };
    body.querySelectorAll("th").forEach(th => th.onclick = () => {
      const k = th.dataset.k;
      ADM.sort = { key: k, dir: ADM.sort.key === k ? -ADM.sort.dir : (k === "name" || k === "pn" ? 1 : -1) };
      drawTable(people);
    });
    draw();
  }

  function personDetail(p) {
    const m = openModal(`<h2>${esc(p.name)} <span class="muted small">· מ.א ${esc(p.pn)}</span></h2>
      <div class="small muted">ממוצע: ${p.avg == null ? "–" : p.avg} · הושלמו ${p.done}/9</div>
      <table class="scores" style="margin-top:10px"><thead><tr><th>נושא</th><th>ניסיונות (ציון · תאריך)</th><th>שגויות בניסיון האחרון</th><th></th></tr></thead><tbody>
      ${TOPICS.map(t => {
        const at = p.topics[t.id] || [];
        const last = at[at.length - 1];
        return `<tr><td>${esc(t.name)}</td>
          <td>${at.length ? at.map((a, n) => `<button class="attempt" data-ex="${t.id}:${n}" title="צפייה במבחן"><span class="sc ${scoreClass(a.score)}">${a.score}</span> <span class="small muted">${fmtDate(a.ts)}</span> <span class="small">🔍 צפייה</span></button>`).join("") : `<span class="muted">טרם הוגש</span>`}</td>
          <td class="small">${last ? (last.wrong && last.wrong.length ? "שאלות " + last.wrong.join(", ") : "אין 🎯") : ""}</td>
          <td>${at.length ? `<button class="btn-mini" data-rt="${t.id}">⟲ איפוס</button>` : ""}</td></tr>`;
      }).join("")}</tbody></table>
      <div class="acts"><button class="btn btn-light" id="mClose">סגירה</button><button class="btn btn-danger" id="mResetP">⟲ איפוס כל הנושאים של ${esc(p.name)}</button></div>`, true);
    $("#mClose", m).onclick = closeModal;
    m.querySelectorAll("[data-ex]").forEach(b => b.onclick = () => { const [tid, n] = b.dataset.ex.split(":"); examView(p, tid, +n); });
    $("#mResetP", m).onclick = () => resetDialog(p.pn, "*", `כל הנושאים של <b>${esc(p.name)}</b>`);
    m.querySelectorAll("[data-rt]").forEach(b => b.onclick = () => resetDialog(p.pn, b.dataset.rt, `הנושא <b>${esc(topicById(b.dataset.rt).name)}</b> של <b>${esc(p.name)}</b>`));
  }

  // צפייה במבחן של חניך (לערעורים): מה סימן בכל שאלה מול התשובה הנכונה
  function examView(p, tid, n) {
    const t = topicById(tid), qs = questions(tid);
    const at = p.topics[tid] || [], row = at[n];
    if (!row) return;
    const ans = answersOf(row);
    let body;
    if (!ans) {
      body = `<div class="notice">כדי לראות את התשובות צריך לעדכן את הקוד בגיליון (בדף ההוראות, בחלק "עדכון הקוד").</div>`;
    } else {
      const now = qs.filter((q, k) => sameSet((ans[k] || []).slice().sort(), correctSet(q))).length;
      const nowScore = Math.round((now / qs.length) * 100);
      body = `${nowScore !== row.score || row.total !== qs.length ? `<div class="notice">לפי מפתח התשובות הנוכחי הציון הוא ${nowScore} (${now}/${qs.length}). המפתח או השאלות שונו אחרי ההגשה, והציון שנרשם בזמן ההגשה הוא ${row.score}.</div>` : ""}
        <div class="small muted">ירוק – התשובה הנכונה · אדום – תשובה שהחניך סימן ואינה נכונה</div>
        ${reviewHTML(qs, ans, "החניך סימן")}`;
    }
    const m = openModal(`<h2>${t.ico} ${esc(t.name)} · ${esc(p.name)}</h2>
      <div class="small muted">מ.א ${esc(p.pn)} · ניסיון ${n + 1} מתוך ${at.length} · ${fmtDate(row.ts)} · ציון <b>${row.score}</b> (${row.correct}/${row.total})</div>
      ${body}
      <div class="acts no-print"><button class="btn btn-light" id="mBack">→ חזרה</button><button class="btn btn-light" id="mPrint">🖨️ הדפסה</button></div>`, true);
    $("#mBack", m).onclick = () => personDetail(p);
    $("#mPrint", m).onclick = () => window.print();
  }

  /* ---------- admin: איפוס ---------- */
  const RESET_NOTE = "הציונים יוסרו מהדוח ויועברו ללשונית \"ארכיון איפוסים\" בגיליון (לא נמחקים לגמרי). אצל החניכים ההתקדמות והציונים יתאפסו בכניסה הבאה לאתר, וגם שאלון פתוח יתחיל מחדש.";
  async function adminReset(pn, topic) {
    if (!CFG.SCRIPT_URL) {   // מצב בדיקה: רק המכשיר הזה
      const ts = new Date().toISOString();
      S.local = S.local.filter(r => !((pn === "*" || r.pn === pn) && (topic === "*" || r.topic === topic)));
      Object.keys(S.users).forEach(x => { if (pn === "*" || x === pn) applyResets(x, [{ ts, topic }]); });
      save();
      return { ok: true };
    }
    const key = sessionStorage.getItem("suphere_admin");
    const j = await (await fetch(api({ action: "reset", key, pn, topic }))).json();
    if (j && j.service) throw new Error("update");
    if (!j || !j.ok) throw new Error(j && j.error === "auth" ? "סיסמה שגויה" : (j && j.error) || "שגיאה בשרת");
    return j;
  }
  async function runReset(pn, topic) {
    try {
      const j = await adminReset(pn, topic);
      closeModal();
      toast(j.moved != null ? `האיפוס בוצע (${j.moved} הגשות הועברו לארכיון)` : "האיפוס בוצע");
      renderAdmin();
    } catch (e) {
      if (e.message === "update") {
        openModal(`<h2>צריך לעדכן את הקוד בגיליון</h2><p>האיפוס דורש את הגרסה החדשה של הקוד ב-Apps Script. ההוראות (כ-2 דקות) נמצאות בדף ההוראות, בחלק "עדכון הקוד".</p>
          <div class="acts"><a class="btn btn-primary" href="guide.html#update" target="_blank" rel="noopener">לדף ההוראות</a><button class="btn btn-light" id="mNo">סגירה</button></div>`);
        $("#mNo").onclick = closeModal;
      } else { closeModal(); toast("האיפוס נכשל: " + e.message); }
    }
  }
  function resetDialog(pn, topic, label) {
    const m = openModal(`<h2>איפוס התקדמות</h2><p>לאפס את ${label}?</p><p class="small muted">${esc(RESET_NOTE)}</p>
      <div class="acts"><button class="btn btn-danger" id="mOk">איפוס</button><button class="btn btn-light" id="mNo">ביטול</button></div>`);
    $("#mNo", m).onclick = closeModal;
    $("#mOk", m).onclick = e => { e.target.disabled = true; e.target.textContent = "מאפס…"; runReset(pn, topic); };
  }
  function resetAllDialog() {
    const m = openModal(`<h2>איפוס כללי – כל החניכים</h2><p>הפעולה מאפסת את <b>כל הציונים וכל ההתקדמות של כל החניכים</b>, למשל לפני מחזור חדש.</p><p class="small muted">${esc(RESET_NOTE)}</p>
      <div class="field"><label for="mConf">כדי לאשר, הקלידו: איפוס</label><input id="mConf" autocomplete="off"></div>
      <div class="acts"><button class="btn btn-danger" id="mOk" disabled>איפוס כל החניכים</button><button class="btn btn-light" id="mNo">ביטול</button></div>`);
    $("#mNo", m).onclick = closeModal;
    $("#mConf", m).oninput = e => { $("#mOk", m).disabled = e.target.value.trim() !== "איפוס"; };
    $("#mOk", m).onclick = e => { e.target.disabled = true; e.target.textContent = "מאפס…"; runReset("*", "*"); };
  }

  function drawMiss() {
    const body = $("#admBody");
    const tid = ADM.missTopic;
    const qs = questions(tid);
    // use each trainee's latest attempt in this topic
    const latest = {};
    ADM.rows.filter(r => r.topic === tid).sort((a, b) => new Date(a.ts) - new Date(b.ts)).forEach(r => { latest[r.pn] = r; });
    const subs = Object.values(latest);
    const miss = qs.map((q, i) => ({ i, q, n: subs.filter(r => (r.wrong || []).includes(i + 1)).length }));
    miss.sort((a, b) => b.n - a.n);
    body.innerHTML = `
      <div class="toolbar">${TOPICS.map(t => `<button class="tab ${t.id === tid ? "on" : ""}" data-mt="${t.id}">${esc(t.name)}</button>`).join("")}</div>
      <p class="small muted">כמה חניכים טעו בכל שאלה (לפי הניסיון האחרון של כל חניך). ${subs.length} חניכים הגישו את הנושא הזה.</p>
      <div class="miss">${subs.length ? miss.map(m => {
        const pct = Math.round((m.n / subs.length) * 100);
        return `<div class="row"><div><b>${m.i + 1}.</b> ${esc(m.q.q)}<div class="small muted">תשובה נכונה: ${[...m.q.a].map(c => c + ". " + esc(m.q.o[letterIdx(c)])).join(" / ")}</div></div>
          <div class="mini-bar"><i style="width:${pct}%;background:${pct >= 50 ? "var(--bad)" : pct >= 25 ? "var(--gold)" : "var(--ok)"}"></i></div>
          <div style="text-align:center"><b>${pct}%</b><div class="small muted">${m.n} טעו</div></div></div>`;
      }).join("") : `<div class="card muted">עדיין אין הגשות בנושא הזה.</div>`}</div>`;
    body.querySelectorAll("[data-mt]").forEach(b => b.onclick = () => { ADM.missTopic = b.dataset.mt; drawMiss(); });
  }

  function exportCSV(people) {
    const head = ["שם מלא", "מספר אישי", ...TOPICS.map(t => t.name), "ממוצע", "נושאים שהושלמו", "פעילות אחרונה"];
    const lines = [head].concat(people.map(p => [p.name, p.pn, ...p.latest.map(s => s == null ? "" : s), p.avg == null ? "" : p.avg, p.done, fmtDate(p.last)]));
    const csv = "﻿" + lines.map(r => r.map(c => {
      let s = String(c);
      if (/^[=+\-@]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    }).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "ציוני-מקראות-ישראל-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    toast("הקובץ ירד ✓");
  }

  /* ---------- start ---------- */
  route();
  flushQueue();
})();
