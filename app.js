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

  /* ---------- backend ---------- */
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
    const total = TOPICS.reduce((s, t) => s + questions(t.id).length, 0);
    app.innerHTML = `
    <section class="cover">
      <div class="cover-hero">
        <div class="hero-body">
          <span class="hero-kicker">🎖️ קורס הכנה לקצונה · לקראת בה"ד 1</span>
          <div class="hero-title">מבחני מקראות ישראל</div>
          <div class="hero-name">s<span class="up">UP</span>here</div>
          <p class="hero-text">כאן מתרגלים את כל נושאי "מקראות ישראל" לפני הכניסה לבה"ד 1. בכל נושא – שאלה אחת בכל פעם, מפת שאלות לקפיצה מהירה, סימון שאלות לחזרה, וציון בסוף. סיימתם את כל 9 הנושאים? מחכה לכם מסך סיכום אישי.</p>
          <div class="hero-motto">אחריי!<small>הדרך לקצונה מתחילה בהכנה טובה</small></div>
        </div>
        <div class="hero-stats">
          <div><b>9</b>נושאים</div>
          <div><b>${total}</b>שאלות</div>
          <div><b>0-100</b>ציון לכל נושא</div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <img class="officer" src="img/officer.jpg" alt="">
          <div class="badge"><img src="img/sapir.jpg" alt=""></div>
        </div>
      </div>
      <form class="card login" id="loginForm" novalidate>
        <h2>כניסת חניכים</h2>
        <p class="muted" style="margin:0">הזינו שם מלא ומספר אישי כדי להתחיל.</p>
        <div class="field">
          <label for="fName">שם מלא</label>
          <input id="fName" autocomplete="name" placeholder="לדוגמה: ישראל ישראלי" required>
          <div class="err" id="eName"></div>
        </div>
        <div class="field">
          <label for="fPn">מספר אישי</label>
          <input id="fPn" inputmode="numeric" pattern="[0-9]*" maxlength="9" placeholder="7 ספרות" autocomplete="off" required>
          <div class="err" id="ePn"></div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">כניסה ותחילת תרגול ←</button>
        <p class="privacy">הציונים שלך יוצגו למפקדת הקורס בלבד.</p>
        <div class="login-foot">
          <span class="small muted">בהצלחה! 💪</span>
          <button type="button" class="linkbtn" id="adminLink">כניסת מפקדת ←</button>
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
    go("#/home");
  }

  /* ---------- home ---------- */
  function renderHome() {
    const u = me();
    const doneCount = TOPICS.filter(t => results(u, t.id).length).length;
    const first = u.name.split(" ")[0];
    app.innerHTML = `
      <div class="welcome">
        <div>
          <h1>היי ${esc(first)}, בואו נתחיל 👋</h1>
          <div class="muted">בחרו נושא. אפשר לצאת באמצע ולחזור – ההתקדמות נשמרת.</div>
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
          else if (answered) status = `<span class="pill pill-prog">בתהליך · ${answered}/${n}</span>`;
          else status = `<span class="pill pill-gray">טרם התחיל</span>`;
          return `<button class="topic ${sc != null ? "done" : ""}" data-t="${t.id}">
            <div class="t-top"><div class="ico">${sc != null ? "✅" : t.ico}</div>
              <div><div class="t-num">נושא ${i + 1} · ${n} שאלות</div><div class="t-name">${esc(t.name)}</div></div></div>
            <div class="t-foot"><span class="small muted">${sc != null ? (CFG.ALLOW_RETAKE ? "לחצו לצפייה / תרגול נוסף" : "הושלם") : "לחצו להתחלה"}</span>${status}</div>
          </button>`;
        }).join("")}
      </div>
      <div class="summary-cta ${doneCount === 9 ? "" : "locked"}">
        <div><b style="font-size:18px">מסך סיכום אישי</b><div class="small" style="opacity:.8">${doneCount === 9 ? "סיימת את כל הנושאים! כל הכבוד 🎉" : `נפתח לאחר השלמת כל 9 הנושאים (נותרו ${9 - doneCount})`}</div></div>
        <button class="btn ${doneCount === 9 ? "btn-primary" : "btn-light"}" id="sumBtn" ${doneCount === 9 ? "" : "disabled"}>לצפייה בסיכום</button>
      </div>`;
    app.querySelectorAll(".topic").forEach(b => b.onclick = () => {
      const tid = b.dataset.t;
      if (lastScore(u, tid) != null) go("#/result/" + tid); else go("#/quiz/" + tid);
    });
    $("#sumBtn").onclick = () => go("#/summary");
  }

  /* ---------- quiz ---------- */
  function renderQuiz(tid) {
    const u = me();
    const t = topicById(tid);
    const qs = questions(tid);
    if (lastScore(u, tid) != null && !CFG.ALLOW_RETAKE) { go("#/result/" + tid); return; }
    u.progress = u.progress || {};
    // שמירת התקדמות לפי מספר שאלה: אם מספר השאלות בנושא השתנה, מתחילים מחדש
    if (u.progress[tid] && u.progress[tid].n != null && u.progress[tid].n !== qs.length) delete u.progress[tid];
    if (u.progress[tid] && u.progress[tid].n == null && tid === "ch9") delete u.progress[tid];
    const P = u.progress[tid] = u.progress[tid] || { answers: {}, flags: [], idx: 0 };
    P.n = qs.length;
    if (P.idx >= qs.length) P.idx = 0;
    save();

    app.innerHTML = `
      <div class="quiz-head">
        <button class="btn btn-light back" id="backBtn" aria-label="חזרה לנושאים">→<span class="lbl"> לנושאים</span></button>
        <h1>${t.ico} ${esc(t.name)}</h1>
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
        save(); render();
      });
      $("#prevBtn").onclick = () => { P.idx = Math.max(0, i - 1); save(); render(); scrollQ(); };
      const nb = $("#nextBtn"); if (nb) nb.onclick = () => { P.idx = i + 1; save(); render(); scrollQ(); };
      const fb = $("#finishBtn"); if (fb) fb.onclick = finish;
      $("#flagBtn").onclick = () => {
        P.flags = flagged ? P.flags.filter(x => x !== i) : [...P.flags, i];
        save(); render();
      };
      $("#openMap").onclick = openMap;
      $("#grid").querySelectorAll(".cell").forEach(c => c.onclick = () => { P.idx = +c.dataset.k; save(); closeMap(); render(); scrollQ(); });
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
      if (g) g.onclick = () => { closeModal(); P.idx = unanswered.length ? unanswered[0] : flags[0]; save(); render(); scrollQ(); };
    }

    function grade() {
      let correct = 0; const wrong = []; const answers = [];
      qs.forEach((q, k) => {
        const sel = (P.answers[k] || []).slice().sort();
        answers.push(sel.map(x => LETTERS[x]).join(""));
        if (sameSet(sel, correctSet(q))) correct++; else wrong.push(k + 1);
      });
      const score = Math.round((correct / qs.length) * 100);
      const attempt = results(u, tid).length + 1;
      const rec = { id: uid(), ts: new Date().toISOString(), name: u.name, pn: S.current, topic: tid, topicName: t.name, score, correct, total: qs.length, wrong, answers, attempt };
      u.results = u.results || {};
      (u.results[tid] = u.results[tid] || []).push({ score, correct, total: qs.length, ts: rec.ts, answers: P.answers, attempt });
      delete u.progress[tid];
      save();
      submitResult(rec);
      go("#/result/" + tid + "/new");
    }

    render();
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
        <div class="review">${qs.map((q, k) => {
          const sel = (r.answers && r.answers[k]) || [];
          const cs = correctSet(q);
          const good = sameSet(sel.slice().sort(), cs);
          return `<div class="rv ${good ? "good" : "wrong"}">
            <div class="rq">${good ? "✅" : "❌"} ${k + 1}. ${esc(q.q)}</div>
            ${q.o.map((o, j) => {
              const isC = cs.includes(j), isS = sel.includes(j);
              const cls = isC ? "correct" : isS ? "chosen-wrong" : "";
              const tag = isC && isS ? "✓ סימנת" : isC ? "התשובה הנכונה" : isS ? "סימנת" : "";
              return `<div class="ro ${cls}"><b>${LETTERS[j]}.</b> <span>${esc(o)}</span>${tag ? `<span class="tag">${tag}</span>` : ""}</div>`;
            }).join("")}
            ${!sel.length ? `<div class="small" style="color:var(--bad);margin-top:4px">לא נענתה</div>` : ""}
          </div>`;
        }).join("")}</div>` : ""}
      </div>`;
    const b1 = $("#toSum"); if (b1) b1.onclick = () => go("#/summary");
    const b2 = $("#toNext"); if (b2) b2.onclick = () => go("#/quiz/" + nextTopic.id);
    $("#toHome").onclick = () => go("#/home");
    const rt = $("#retake");
    if (rt) rt.onclick = () => confirmBox("תרגול נוסף", "לפתוח את השאלון מחדש? הציון הקודם נשמר, והניסיון החדש יירשם גם הוא.", "התחלה", () => go("#/quiz/" + tid));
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
              <div class="small muted" style="margin-top:6px">הציונים נשלחו למפקדת הקורס. בהצלחה בבה"ד 1 – אחריי!</div>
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
    const url = CFG.SCRIPT_URL + (CFG.SCRIPT_URL.includes("?") ? "&" : "?") + "action=results&key=" + encodeURIComponent(key) + "&t=" + Date.now();
    const res = await fetch(url);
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
      <table class="scores" style="margin-top:10px"><thead><tr><th>נושא</th><th>ניסיונות (ציון · תאריך)</th><th>שגויות בניסיון האחרון</th></tr></thead><tbody>
      ${TOPICS.map(t => {
        const at = p.topics[t.id] || [];
        const last = at[at.length - 1];
        return `<tr><td>${esc(t.name)}</td>
          <td>${at.length ? at.map(a => `<span class="sc ${scoreClass(a.score)}">${a.score}</span> <span class="small muted">${fmtDate(a.ts)}</span>`).join("<br>") : `<span class="muted">טרם הוגש</span>`}</td>
          <td class="small">${last ? (last.wrong && last.wrong.length ? "שאלות " + last.wrong.join(", ") : "אין 🎯") : ""}</td></tr>`;
      }).join("")}</tbody></table>
      <div class="acts"><button class="btn btn-light" id="mClose">סגירה</button></div>`, true);
    $("#mClose", m).onclick = closeModal;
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
