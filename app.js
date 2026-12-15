// Sharp: a 10-minute daily thinking session. All data stays on this device (localStorage).
(() => {
  "use strict";

  // ---------- storage ----------
  const KEY = "sharp.v1";
  const blank = () => ({
    v: 1, days: {}, seen: {}, cards: {}, plans: {}, missions: {},
    calib: [], fermi: [], mc: [], journal: [], bonus: {}, settings: { remind: "07:30" }
  });
  function load() {
    try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); }
    catch (e) { return blank(); }
  }
  let S = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(S));

  // ---------- dates ----------
  const pad = (n) => String(n).padStart(2, "0");
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => keyOf(new Date());
  const addDays = (k, n) => { const [y, m, d] = k.split("-").map(Number); return keyOf(new Date(y, m - 1, d + n)); };
  const dow = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d).getDay(); };
  const DAYNAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  // ---------- helpers ----------
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const byId = (type, id) => CONTENT[type].find((x) => x.id === id);
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fmt = (n) => {
    const a = Math.abs(n);
    if (a >= 1e9) return +(n / 1e9).toPrecision(3) + " billion";
    if (a >= 1e6) return +(n / 1e6).toPrecision(3) + " million";
    return Number(n.toPrecision(4)).toLocaleString();
  };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");

  // Pick n unseen items of a type, recycling once everything has been seen.
  function pick(type, n) {
    const all = CONTENT[type].map((x) => x.id);
    let seen = S.seen[type] || [];
    let pool = all.filter((id) => !seen.includes(id));
    if (pool.length < n) { seen = []; pool = all; }
    const chosen = shuffle(pool).slice(0, n);
    S.seen[type] = seen.concat(chosen);
    return chosen;
  }

  // Parse "2.5k", "3 million", "1,200", "3e9".
  function parseNum(str) {
    let s = String(str).toLowerCase().replace(/[,$\s]/g, "");
    const mult = { k: 1e3, thousand: 1e3, m: 1e6, mil: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 };
    const m = s.match(/^([0-9]*\.?[0-9]+(?:e[0-9]+)?)([a-z]*)$/);
    if (!m) return NaN;
    const base = parseFloat(m[1]);
    if (!m[2]) return base;
    return mult[m[2]] ? base * mult[m[2]] : NaN;
  }

  // ---------- spaced review ----------
  const INTERVALS = [1, 3, 7, 16, 35, 90];
  function addCard(id) { if (!S.cards[id]) S.cards[id] = { box: 0, due: addDays(today(), 1) }; }
  function dueCards() {
    const t = today();
    return Object.entries(S.cards).filter(([, c]) => c.due <= t).sort((a, b) => a[1].due.localeCompare(b[1].due)).map(([id]) => id);
  }
  function grade(id, ok) {
    const c = S.cards[id];
    c.box = ok ? Math.min(c.box + 1, INTERVALS.length - 1) : 0;
    c.due = addDays(today(), ok ? INTERVALS[c.box] : 1);
  }

  // ---------- drills ----------
  const DRILLS = {
    fermi: { name: "Fermi estimate", blurb: "Break a big number into pieces you can estimate." },
    argument: { name: "Argument check", blurb: "Spot the flaw in a claim." },
    bias: { name: "Bias scenario", blurb: "Catch the mental shortcut before it catches you." },
    calibration: { name: "Calibration", blurb: "Say how sure you are, then see if your confidence is honest." },
    puzzle: { name: "Logic puzzle", blurb: "Slow down and check your first instinct." },
    premortem: { name: "Pre-mortem", blurb: "Stress-test a real decision before you make it." },
    review: { name: "Weekly review", blurb: "Look back at your week and set one goal." }
  };
  const BY_DAY = ["review", "fermi", "argument", "bias", "calibration", "puzzle", "premortem"];

  // ---------- day state ----------
  function day() {
    const t = today();
    if (!S.days[t]) S.days[t] = { step: 0, done: false };
    return S.days[t];
  }

  function pendingCheckin() {
    const t = today();
    const plans = Object.keys(S.plans).filter((k) => k < t && !S.plans[k].checked).sort();
    const missions = Object.keys(S.missions).filter((k) => k < t && S.missions[k].status === "pending").sort();
    return { plan: plans.pop() || null, mission: missions.pop() || null, olderPlans: plans, olderMissions: missions };
  }

  function startSession() {
    const d = day();
    if (!d.steps) {
      const pc = pendingCheckin();
      // Quietly close anything older than the latest unchecked item.
      pc.olderPlans.forEach((k) => (S.plans[k].checked = true));
      pc.olderMissions.forEach((k) => (S.missions[k].status = "skipped"));
      d.steps = (pc.plan || pc.mission ? ["checkin"] : []).concat(["recall", "drill", "fact", "people", "plan"]);
      d.checkin = { plan: pc.plan, mission: pc.mission };
      d.recall = { ids: dueCards().slice(0, 5), i: 0, shown: false };
      d.drill = BY_DAY[dow(today())];
      d.fact = pick("facts", 1)[0];
      d.social = pick("social", 1)[0];
      initDrill(d);
      save();
    }
    view = "session";
    render();
  }

  function initDrill(d) {
    const t = d.drill;
    d.ds = { i: 0, answers: [] };
    if (t === "fermi") d.ds.ids = pick("fermi", 1);
    if (t === "calibration") d.ds.ids = pick("calibration", 5);
    if (t === "argument" || t === "bias" || t === "puzzle") d.ds.ids = pick(t, 2);
  }

  const STEP_TITLES = { checkin: "Check in", recall: "Recall", drill: "Think", fact: "Learn", people: "Connect", plan: "Plan" };

  function nextStep() {
    const d = day();
    d.step++;
    if (d.step >= d.steps.length) { d.done = true; view = "done"; }
    save();
    render();
    window.scrollTo(0, 0);
  }

  // ---------- views ----------
  let view = "home";
  let bindings = [];
  let lastScreen = "";
  const on = (sel, ev, fn) => bindings.push([sel, ev, fn]);

  function render() {
    bindings = [];
    const html = { home: viewHome, session: viewSession, done: viewDone, progress: viewProgress, bonus: viewBonus }[view]();
    const app = $("#app");
    app.innerHTML = html;
    const d = S.days[today()] || {};
    const screenKey = view + "|" + (d.step || 0) + "|" + (d.ds ? d.ds.i : "") + "|" + (d.recall ? d.recall.i : "") + "|" + (bonusItem ? bonusItem.id : "");
    if (screenKey !== lastScreen) { app.classList.remove("fade"); void app.offsetWidth; app.classList.add("fade"); lastScreen = screenKey; }
    bindings.forEach(([sel, ev, fn]) => $$(sel).forEach((el) => el.addEventListener(ev, (e) => fn(e, el))));
  }

  function streak() {
    let k = today();
    if (!(S.days[k] && S.days[k].done)) k = addDays(k, -1);
    let n = 0;
    while (S.days[k] && S.days[k].done) { n++; k = addDays(k, -1); }
    return n;
  }
  function bestStreak() {
    const done = Object.keys(S.days).filter((k) => S.days[k].done).sort();
    let best = 0, run = 0, prev = null;
    done.forEach((k) => { run = prev && addDays(prev, 1) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; });
    return best;
  }

  function weekDots() {
    const t = today();
    let out = '<div class="week">';
    for (let i = 6; i >= 0; i--) {
      const k = addDays(t, -i);
      const on = S.days[k] && S.days[k].done;
      out += `<div><i class="${on ? "on" : ""} ${i === 0 ? "today" : ""}"></i>${DAYNAMES[dow(k)][0]}</div>`;
    }
    return out + "</div>";
  }

  let installEvt = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; if (view === "home") render(); });
  const standalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;

  function viewHome() {
    const d = S.days[today()];
    const h = new Date().getHours();
    const greet = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
    const drill = DRILLS[(d && d.drill) || BY_DAY[dow(today())]];
    const due = dueCards().length;
    const started = d && d.steps && !d.done;
    const s = streak();
    on("#start", "click", () => (d && d.done ? ((view = "done"), render()) : startSession()));
    on("#progress", "click", () => { view = "progress"; render(); });
    on("#install", "click", async () => { if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; render(); } });
    return `
      <div class="top"><div class="brand">Sharp<span>.</span></div><button class="iconbtn" id="progress">Progress</button></div>
      <p class="muted" style="margin-bottom:4px">${greet}. ${DAYNAMES[dow(today())]}.</p>
      <h1>${d && d.done ? "Done for today." : "Ten minutes to think better."}</h1>
      <div class="card hero" style="margin-top:14px">
        <div class="eyebrow">Today's session · about 10 min</div>
        <div class="list-item"><b>Recall</b> <span class="muted">· ${due ? `${Math.min(due, 5)} card${due === 1 ? "" : "s"} due` : "nothing due yet"}</span></div>
        <div class="list-item"><b>${drill.name}</b> <span class="muted">· ${drill.blurb}</span></div>
        <div class="list-item"><b>Fact of the day</b> <span class="muted">· something useful, added to your review deck</span></div>
        <div class="list-item"><b>People skill</b> <span class="muted">· one habit to try today</span></div>
        <div class="list-item"><b>Plan</b> <span class="muted">· top 3 and one if-then plan</span></div>
        <button class="btn" id="start">${d && d.done ? "See today's summary" : started ? "Continue session" : "Start today's session"}</button>
      </div>
      ${weekDots()}
      <p class="center muted small" style="margin-top:8px">${s ? `${s}-day streak` : "Start a streak today"}</p>
      <div class="spacer"></div>
      ${!standalone() && installEvt ? '<button class="btn secondary" id="install">Install Sharp on this phone</button>' : ""}
      ${!standalone() && !installEvt ? '<p class="center muted small">Tip: in Chrome, tap ⋮ then "Add to Home screen" to install Sharp like an app.</p>' : ""}`;
  }

  function header(d) {
    const segs = d.steps.map((_, i) => `<i class="${i < d.step ? "done" : i === d.step ? "now" : ""}"></i>`).join("");
    on("#home", "click", () => { view = "home"; render(); });
    return `
      <div class="top"><div class="brand">Sharp<span>.</span></div><button class="iconbtn" id="home">Pause</button></div>
      <div class="steps">${segs}</div>
      <div class="steplabel"><span>${STEP_TITLES[d.steps[d.step]]}</span><span>${d.step + 1} of ${d.steps.length}</span></div>`;
  }

  function viewSession() {
    const d = day();
    if (!d.steps) { startSession(); return ""; }
    if (d.done) { view = "done"; return viewDone(); }
    const step = d.steps[d.step];
    const body = { checkin: stepCheckin, recall: stepRecall, drill: stepDrill, fact: stepFact, people: stepPeople, plan: stepPlan }[step](d);
    return header(d) + body;
  }

  // ----- step: check-in -----
  function stepCheckin(d) {
    const p = d.checkin.plan ? S.plans[d.checkin.plan] : null;
    const m = d.checkin.mission ? S.missions[d.checkin.mission] : null;
    let html = `<h2>How did it go?</h2><p class="muted">A quick look back at what you planned.</p>`;
    if (p) {
      html += `<div class="card"><h3>Your top ${p.items.length === 1 ? "task" : p.items.length}</h3>`;
      p.items.forEach((it, i) => {
        html += `<label class="check"><input type="checkbox" data-i="${i}" class="pchk" ${it.done ? "checked" : ""}><span style="color:var(--ink);font-size:16px">${esc(it.t)}</span></label>`;
      });
      if (p.ifThen) {
        html += `<p style="margin-top:14px"><b>If</b> ${esc(p.ifThen.if)}, <b>then</b> ${esc(p.ifThen.then)}.</p><p class="muted small">Did you follow through?</p>
          <div class="chips"><button class="chip ifc ${p.ifThen.done === true ? "on" : ""}" data-v="1">Yes</button><button class="chip ifc ${p.ifThen.done === false ? "on" : ""}" data-v="0">Not this time</button></div>`;
      }
      html += `</div>`;
    }
    if (m) {
      const s = byId("social", m.id);
      html += `<div class="card"><h3>${esc(s.t)}</h3><p class="muted">${esc(s.m)}</p><p class="small muted">Did you try it?</p>
        <div class="chips"><button class="chip mc ${m.status === "tried" ? "on" : ""}" data-v="tried">Yes</button><button class="chip mc ${m.status === "missed" ? "on" : ""}" data-v="missed">Didn't get to it</button></div>
        <label for="mnote">How did it go? (optional)</label><input type="text" id="mnote" value="${esc(m.note || "")}" placeholder="One line"></div>`;
    }
    html += `<button class="btn" id="next">Continue</button>`;
    on(".pchk", "change", (e, el) => { p.items[+el.dataset.i].done = el.checked; save(); });
    on(".ifc", "click", (e, el) => { p.ifThen.done = el.dataset.v === "1"; save(); render(); });
    on(".mc", "click", (e, el) => { m.status = el.dataset.v; save(); render(); });
    on("#mnote", "input", (e, el) => { m.note = el.value; save(); });
    on("#next", "click", () => {
      if (p) p.checked = true;
      if (m && m.status === "pending") m.status = "missed";
      nextStep();
    });
    return html;
  }

  // ----- step: recall -----
  function stepRecall(d) {
    const r = d.recall;
    if (!r.ids.length) {
      on("#next", "click", nextStep);
      return `<h2>Recall</h2><div class="card"><p>Nothing to review yet.</p><p class="muted">Each fact you learn comes back here after 1 day, then 3, 7, 16, and 35 days. Recalling it at those gaps is what makes it stick.</p></div><button class="btn" id="next">Continue</button>`;
    }
    if (r.i >= r.ids.length) {
      const got = (r.results || []).filter(Boolean).length;
      on("#next", "click", nextStep);
      return `<h2>Recall</h2><div class="card"><p class="prompt">You remembered ${got} of ${r.ids.length}.</p><p class="muted">Missed cards come back tomorrow. Remembered ones wait longer each time.</p></div><button class="btn" id="next">Continue</button>`;
    }
    const f = byId("facts", r.ids[r.i]);
    on("#show", "click", () => { r.shown = true; save(); render(); });
    on(".grade", "click", (e, el) => {
      const ok = el.dataset.v === "1";
      grade(f.id, ok);
      (r.results = r.results || []).push(ok);
      r.i++; r.shown = false; save(); render();
    });
    return `<h2>Recall</h2><p class="muted small">Card ${r.i + 1} of ${r.ids.length}. Try to answer in your head first.</p>
      <div class="card"><span class="tag">${esc(f.cat)}</span><p class="prompt">${esc(f.q)}</p>
      ${r.shown ? `<div class="verdict good"><b>${esc(f.a)}</b>${esc(f.t)}</div>` : ""}</div>
      ${r.shown
        ? `<div class="row"><button class="btn secondary grade" data-v="0">Missed it</button><button class="btn grade" data-v="1">Got it</button></div>`
        : `<button class="btn" id="show">Show answer</button>`}`;
  }

  // ----- step: drill -----
  function drillStarted(d) { return d.ds.answers.length > 0 || d.ds.fermiDone || d.ds.saved; }

  function swapper(d) {
    if (drillStarted(d)) return "";
    on("#swap", "click", () => { d.ds.swapOpen = !d.ds.swapOpen; save(); render(); });
    on(".swapto", "click", (e, el) => { d.drill = el.dataset.t; initDrill(d); save(); render(); });
    const opts = Object.keys(DRILLS).filter((k) => k !== d.drill)
      .map((k) => `<button class="chip swapto" data-t="${k}">${DRILLS[k].name}</button>`).join("");
    return `<button class="btn link" id="swap">${d.ds.swapOpen ? "Keep this drill" : "Try a different drill today"}</button>
      ${d.ds.swapOpen ? `<div class="chips" style="justify-content:center">${opts}</div>` : ""}`;
  }

  function stepDrill(d) {
    const t = d.drill;
    const head = `<div class="eyebrow">${DRILLS[t].name}</div>`;
    if (t === "fermi") return head + drillFermi(d) + swapper(d);
    if (t === "calibration") return head + drillCalibration(d) + swapper(d);
    if (t === "premortem") return head + drillPremortem(d) + swapper(d);
    if (t === "review") return head + drillReview(d) + swapper(d);
    return head + drillMC(d, t) + swapper(d);
  }

  function drillFermi(d) {
    const f = byId("fermi", d.ds.ids[0]);
    const ds = d.ds;
    if (!ds.fermiDone) {
      on("#est", "input", (e, el) => { ds.guess = el.value; $("#go").disabled = isNaN(parseNum(el.value)) || parseNum(el.value) <= 0; });
      on("#work", "input", (e, el) => { ds.work = el.value; save(); });
      on("#go", "click", () => {
        const g = parseNum(ds.guess);
        if (!(g > 0)) return;
        ds.fermiDone = true; ds.g = g;
        ds.ratio = Math.max(g / f.a, f.a / g);
        S.fermi.push({ d: today(), id: f.id, ratio: ds.ratio });
        save(); render();
      });
      return `<h2>Estimate it</h2><div class="card"><p class="prompt">${esc(f.q)}</p>
        <label for="work">Your breakdown (optional scratch space)</label><textarea id="work" placeholder="e.g. people × times per day × days...">${esc(ds.work || "")}</textarea>
        <label for="est">Your estimate, in ${esc(f.unit)}</label><input type="text" id="est" inputmode="decimal" autocomplete="off" placeholder="e.g. 5000, 2.5k, 3 million" value="${esc(ds.guess || "")}"></div>
        <button class="btn" id="go" ${isNaN(parseNum(ds.guess || "")) ? "disabled" : ""}>Check my estimate</button>
        <p class="muted small center">No looking it up. The goal is a reasoned guess, not a perfect one.</p>`;
    }
    const r = ds.ratio;
    const [cls, title, msg] = r <= 2 ? ["good", "Excellent", "Within a factor of 2. That's a strong Fermi estimate."]
      : r <= 10 ? ["good", "Right ballpark", "Within 10×. Good enough for most real decisions."]
      : ["bad", "Way off", "More than 10× off. Look at which piece of the breakdown went wrong."];
    on("#next", "click", nextStep);
    return `<h2>Estimate it</h2><div class="card"><p class="prompt">${esc(f.q)}</p>
      <p>You said <b>${fmt(ds.g)}</b>. Answer: <b>${fmt(f.a)} ${esc(f.unit)}</b>.</p>
      <div class="verdict ${cls}"><b>${title}</b>${msg}</div>
      <p style="margin-top:12px">${esc(f.e)}</p></div><button class="btn" id="next">Continue</button>`;
  }

  function drillCalibration(d) {
    const ds = d.ds;
    const n = ds.ids.length;
    if (ds.i >= n) {
      const ok = ds.answers.filter((a) => a.ok).length;
      const avg = Math.round(ds.answers.reduce((s, a) => s + a.conf, 0) / n);
      const gap = avg - Math.round((ok / n) * 100);
      const msg = Math.abs(gap) <= 10 ? "Your confidence matched your accuracy well."
        : gap > 0 ? "You were more confident than accurate. Try lowering your confidence a notch."
        : "You knew more than you thought. You can afford to be a bit more confident.";
      on("#next", "click", nextStep);
      return `<h2>Calibration</h2><div class="card"><p class="prompt">${ok} of ${n} right, with average confidence of ${avg}%.</p><p>${msg}</p>
        <p class="muted small">Five answers is a tiny sample. Your Progress page tracks this over weeks, which is where it gets meaningful.</p></div>
        <button class="btn" id="next">Continue</button>`;
    }
    const c = byId("calibration", ds.ids[ds.i]);
    const a = ds.cur || (ds.cur = {});
    const locked = a.locked;
    on(".tf", "click", (e, el) => { if (locked) return; a.pick = el.dataset.v === "1"; save(); render(); });
    on(".cf", "click", (e, el) => { if (locked) return; a.conf = +el.dataset.v; save(); render(); });
    on("#lock", "click", () => {
      a.locked = true; a.ok = a.pick === c.t;
      ds.answers.push({ id: c.id, conf: a.conf, ok: a.ok });
      S.calib.push({ d: today(), conf: a.conf, ok: a.ok });
      save(); render();
    });
    on("#next", "click", () => { ds.i++; ds.cur = null; save(); render(); });
    const confs = [55, 65, 75, 85, 95];
    return `<h2>True or false?</h2><p class="muted small">Statement ${ds.i + 1} of ${n}. Then say how sure you are.</p>
      <div class="card"><p class="prompt">${esc(c.s)}</p>
      <div class="chips"><button class="chip tf ${a.pick === true ? "on" : ""}" data-v="1">True</button><button class="chip tf ${a.pick === false ? "on" : ""}" data-v="0">False</button></div>
      <label>How sure are you?</label>
      <div class="chips">${confs.map((v) => `<button class="chip cf ${a.conf === v ? "on" : ""}" data-v="${v}">${v}%</button>`).join("")}</div>
      ${locked ? `<div class="verdict ${a.ok ? "good" : "bad"}" style="margin-top:12px"><b>${a.ok ? "Correct" : "Not quite"}</b>${esc(c.e)}</div>` : ""}
      </div>
      ${locked ? `<button class="btn" id="next">${ds.i + 1 < n ? "Next statement" : "See results"}</button>`
        : `<button class="btn" id="lock" ${a.pick === undefined || !a.conf ? "disabled" : ""}>Lock in</button>`}
      <p class="muted small center">55% means a near coin flip. 95% means you'd be shocked to be wrong.</p>`;
  }

  function mcCard(item, type, state, onPick) {
    const picked = state.picked;
    const opts = item.o.map((o, i) => {
      let cls = "opt";
      if (picked !== undefined) cls += i === item.a ? " right" : i === picked ? " wrong" : " dim";
      return `<button class="${cls}" data-i="${i}" ${picked !== undefined ? "disabled" : ""}>${esc(o)}</button>`;
    }).join("");
    on(".opt", "click", (e, el) => onPick(+el.dataset.i));
    const ok = picked === item.a;
    return `<div class="card"><p class="prompt">${esc(item.p)}</p>${opts}
      ${picked !== undefined ? `<div class="verdict ${ok ? "good" : "bad"}"><b>${ok ? "Right" : "Not quite"}${item.name ? ` · ${esc(item.name)}` : ""}</b>${esc(item.e)}</div>` : ""}</div>`;
  }

  function drillMC(d, type) {
    const ds = d.ds;
    const n = ds.ids.length;
    const titles = { argument: "What's wrong with this?", bias: "What's the best call?", puzzle: "Think it through" };
    if (ds.i >= n) { on("#next", "click", nextStep); return `<button class="btn" id="next">Continue</button>`; }
    const item = byId(type, ds.ids[ds.i]);
    const st = ds.cur || (ds.cur = {});
    const html = mcCard(item, type, st, (i) => {
      if (st.picked !== undefined) return;
      st.picked = i;
      ds.answers.push({ id: item.id, ok: i === item.a });
      S.mc.push({ d: today(), type, ok: i === item.a });
      save(); render();
    });
    on("#next", "click", () => { ds.i++; ds.cur = null; save(); if (ds.i >= n) nextStep(); else render(); });
    return `<h2>${titles[type]}</h2><p class="muted small">${ds.i + 1} of ${n}${type === "puzzle" ? ". Your first instinct may be wrong on purpose." : ""}</p>${html}
      ${st.picked !== undefined ? `<button class="btn" id="next">${ds.i + 1 < n ? "Next" : "Continue"}</button>` : ""}`;
  }

  function drillPremortem(d) {
    const ds = d.ds;
    ds.pm = ds.pm || { a: "", b: "", c: "" };
    on(".pm", "input", (e, el) => { ds.pm[el.dataset.k] = el.value; save(); $("#save").disabled = !ds.pm.a.trim() || !ds.pm.b.trim(); });
    on("#save", "click", () => {
      S.journal.push({ d: today(), kind: "Pre-mortem", items: [["Decision", ds.pm.a], ["Why it could fail", ds.pm.b], ["Prevention step", ds.pm.c]] });
      ds.saved = true; save(); nextStep();
    });
    return `<h2>Pre-mortem</h2><p class="muted">Pick a real decision or plan: a purchase, a project, a conversation you need to have.</p>
      <div class="card">
        <label for="pa">1. What are you deciding or planning?</label><textarea class="pm" data-k="a" id="pa" placeholder="e.g. Switching to a new job offer">${esc(ds.pm.a)}</textarea>
        <label for="pb">2. Imagine it's six months later and it went badly. What are the top reasons why?</label><textarea class="pm" data-k="b" id="pb" placeholder="Be specific. The uncomfortable reasons are the useful ones.">${esc(ds.pm.b)}</textarea>
        <label for="pc">3. What's one step you can take now to prevent the most likely one?</label><textarea class="pm" data-k="c" id="pc">${esc(ds.pm.c)}</textarea>
      </div>
      <button class="btn" id="save" ${ds.pm.a.trim() && ds.pm.b.trim() ? "" : "disabled"}>Save and continue</button>
      <p class="muted small center">Imagining failure in advance surfaces risks people usually keep quiet about.</p>`;
  }

  function weekSummary(endKey) {
    const keys = []; for (let i = 0; i < 7; i++) keys.push(addDays(endKey, -i));
    const sessions = keys.filter((k) => S.days[k] && S.days[k].done).length;
    let items = 0, itemsDone = 0, it = 0, itDone = 0;
    keys.forEach((k) => {
      const p = S.plans[k]; if (!p || !p.checked) return;
      items += p.items.length; itemsDone += p.items.filter((x) => x.done).length;
      if (p.ifThen && p.ifThen.done !== null && p.ifThen.done !== undefined) { it++; if (p.ifThen.done) itDone++; }
    });
    const mis = keys.map((k) => S.missions[k]).filter((m) => m && m.status !== "pending");
    const mcs = S.mc.filter((x) => keys.includes(x.d));
    return { sessions, items, itemsDone, it, itDone, mTried: mis.filter((m) => m.status === "tried").length, mTotal: mis.length, mcOk: mcs.filter((x) => x.ok).length, mcN: mcs.length };
  }

  function drillReview(d) {
    const ds = d.ds;
    ds.rv = ds.rv || { a: "", b: "", c: "" };
    const w = weekSummary(addDays(today(), -1));
    on(".rv", "input", (e, el) => { ds.rv[el.dataset.k] = el.value; save(); });
    on("#save", "click", () => {
      S.journal.push({ d: today(), kind: "Weekly review", items: [["Went well", ds.rv.a], ["Change next week", ds.rv.b], ["Goal for next week", ds.rv.c]] });
      ds.saved = true; save(); nextStep();
    });
    return `<h2>Your week</h2>
      <div class="stats">
        <div class="stat"><b>${w.sessions}/7</b><span>sessions</span></div>
        <div class="stat"><b>${pct(w.itemsDone, w.items)}</b><span>planned tasks done</span></div>
        <div class="stat"><b>${w.mTried}/${w.mTotal}</b><span>people missions tried</span></div>
      </div>
      <div class="card">
        <label for="ra">What went well this week?</label><textarea class="rv" data-k="a" id="ra">${esc(ds.rv.a)}</textarea>
        <label for="rb">What will you do differently next week?</label><textarea class="rv" data-k="b" id="rb">${esc(ds.rv.b)}</textarea>
        <label for="rc">One goal for next week</label><input type="text" class="rv" data-k="c" id="rc" value="${esc(ds.rv.c)}">
      </div>
      <button class="btn" id="save">Save and continue</button>`;
  }

  // ----- step: fact -----
  function stepFact(d) {
    const f = byId("facts", d.fact);
    on("#next", "click", () => { addCard(f.id); nextStep(); });
    return `<h2>Fact of the day</h2><div class="card hero"><span class="tag">${esc(f.cat)}</span><p class="prompt">${esc(f.t)}</p>
      <p class="muted"><b style="color:var(--ink)">Why it matters:</b> ${esc(f.w)}</p></div>
      <p class="muted small center">This goes into your review deck. You'll be asked about it tomorrow.</p>
      <button class="btn" id="next">Got it</button>`;
  }

  // ----- step: people -----
  function stepPeople(d) {
    const s = byId("social", d.social);
    const accept = (status) => { S.missions[today()] = { id: s.id, status }; nextStep(); };
    on("#yes", "click", () => accept("pending"));
    on("#skip", "click", () => accept("skipped"));
    return `<h2>People skill</h2><div class="card hero"><h3>${esc(s.t)}</h3><p class="muted">${esc(s.r)}</p>
      <div class="verdict good" style="margin-top:12px"><b>Today's mission</b>${esc(s.m)}</div></div>
      <button class="btn" id="yes">I'll try it today</button><button class="btn link" id="skip">Not today</button>
      <p class="muted small center">Tomorrow I'll ask how it went.</p>`;
  }

  // ----- step: plan -----
  function stepPlan(d) {
    const morning = new Date().getHours() < 12;
    const target = morning ? today() : addDays(today(), 1);
    const when = morning ? "today" : "tomorrow";
    if (!d.planDraft) {
      const carry = [];
      if (d.checkin && d.checkin.plan) S.plans[d.checkin.plan].items.filter((x) => !x.done).forEach((x) => carry.push(x.t));
      const existing = S.plans[target];
      d.planDraft = existing
        ? { items: existing.items.map((x) => x.t).concat(["", "", ""]).slice(0, 3), if: existing.ifThen ? existing.ifThen.if : "", then: existing.ifThen ? existing.ifThen.then : "" }
        : { items: carry.concat(["", "", ""]).slice(0, 3), if: "", then: "" };
    }
    const p = d.planDraft;
    on(".pi", "input", (e, el) => { p.items[+el.dataset.i] = el.value; save(); });
    on("#if", "input", (e, el) => { p.if = el.value; save(); });
    on("#then", "input", (e, el) => { p.then = el.value; save(); });
    on("#save", "click", () => {
      const items = p.items.map((t) => t.trim()).filter(Boolean).map((t) => ({ t, done: false }));
      if (items.length || (p.if.trim() && p.then.trim())) {
        S.plans[target] = { items, ifThen: p.if.trim() && p.then.trim() ? { if: p.if.trim(), then: p.then.trim(), done: null } : null, checked: false };
      }
      nextStep();
    });
    return `<h2>Plan ${when}</h2><p class="muted">The three things that would make ${when} a win.</p>
      <div class="card">
        ${[0, 1, 2].map((i) => `<input type="text" class="pi" data-i="${i}" placeholder="${i + 1}." value="${esc(p.items[i] || "")}">`).join("")}
      </div>
      <div class="card"><h3>One if-then plan</h3><p class="muted small">Tie your most important task to a specific moment. If-then plans make follow-through much more likely.</p>
        <label for="if">If…</label><input type="text" id="if" placeholder="it's 8:00 and I've finished coffee" value="${esc(p.if)}">
        <label for="then">then I will…</label><input type="text" id="then" placeholder="open the report before checking email" value="${esc(p.then)}">
      </div>
      <button class="btn" id="save">Finish session</button>`;
  }

  // ----- done -----
  function viewDone() {
    const s = streak();
    const left = 3 - (S.bonus[today()] || 0);
    on("#home", "click", () => { view = "home"; render(); });
    on("#prog", "click", () => { view = "progress"; render(); });
    on("#bonus", "click", () => { bonusItem = null; view = "bonus"; render(); });
    const m = S.missions[today()];
    const mission = m && m.status === "pending" ? byId("social", m.id) : null;
    const plan = S.plans[today()] || S.plans[addDays(today(), 1)];
    return `<div class="top"><div class="brand">Sharp<span>.</span></div><button class="iconbtn" id="home">Home</button></div>
      <div class="center"><div class="big">✓</div><h1>Done for today.</h1><p class="muted">${s > 1 ? `${s} days in a row. ` : ""}That's your ten minutes. Go live your day.</p></div>
      ${weekDots()}
      ${mission ? `<div class="card" style="margin-top:14px"><div class="eyebrow">Today's mission</div><p>${esc(mission.m)}</p></div>` : ""}
      ${plan && plan.ifThen ? `<div class="card"><div class="eyebrow">Your if-then plan</div><p><b>If</b> ${esc(plan.ifThen.if)}, <b>then</b> ${esc(plan.ifThen.then)}.</p></div>` : ""}
      <div class="spacer"></div>
      ${left > 0 ? `<button class="btn secondary" id="bonus">Bonus puzzle (${left} left today)</button>` : `<p class="center muted small">No more bonus puzzles today. See you tomorrow.</p>`}
      <button class="btn link" id="prog">See your progress</button>`;
  }

  // ----- bonus puzzles (capped, no endless feed) -----
  let bonusItem = null;
  function viewBonus() {
    if (!bonusItem) {
      const type = shuffle(["puzzle", "bias", "argument"])[0];
      bonusItem = { type, id: pick(type, 1)[0], st: {} };
      S.bonus[today()] = (S.bonus[today()] || 0) + 1;
      save();
    }
    const item = byId(bonusItem.type, bonusItem.id);
    const left = 3 - (S.bonus[today()] || 0);
    const html = mcCard(item, bonusItem.type, bonusItem.st, (i) => {
      if (bonusItem.st.picked !== undefined) return;
      bonusItem.st.picked = i;
      S.mc.push({ d: today(), type: bonusItem.type, ok: i === item.a });
      save(); render();
    });
    on("#back", "click", () => { view = "done"; render(); });
    on("#more", "click", () => { bonusItem = null; render(); });
    return `<div class="top"><div class="brand">Sharp<span>.</span></div><button class="iconbtn" id="back">Done</button></div>
      <div class="eyebrow">Bonus · ${DRILLS[bonusItem.type].name}</div>${html}
      ${bonusItem.st.picked !== undefined ? (left > 0 ? `<button class="btn" id="more">Another one (${left} left)</button>` : "") + `<button class="btn ${left > 0 ? "link" : ""}" id="back2">Finish</button>` : ""}`;
  }
  document.addEventListener("click", (e) => { if (e.target && e.target.id === "back2") { view = "done"; render(); } });

  // ----- progress -----
  function calibChart() {
    const buckets = [55, 65, 75, 85, 95].map((c) => {
      const xs = S.calib.filter((a) => a.conf === c);
      return { c, n: xs.length, hit: xs.length ? xs.filter((a) => a.ok).length / xs.length : null };
    });
    const W = 300, H = 200, L = 34, B = 26, T = 10, R = 10;
    const x = (c) => L + ((c - 50) / 50) * (W - L - R);
    const y = (p) => T + (1 - p) * (H - T - B);
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Calibration chart: your accuracy at each confidence level">`;
    [0.5, 0.75, 1].forEach((p) => { svg += `<line x1="${L}" x2="${W - R}" y1="${y(p)}" y2="${y(p)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(p) + 4}" font-size="10" text-anchor="end">${p * 100}%</text>`; });
    svg += `<line x1="${x(50)}" y1="${y(0.5)}" x2="${x(100)}" y2="${y(1)}" stroke="var(--muted)" stroke-dasharray="4 4"/>`;
    const pts = buckets.filter((b) => b.n);
    if (pts.length > 1) svg += `<polyline fill="none" stroke="var(--accent)" stroke-width="2" points="${pts.map((b) => `${x(b.c)},${y(Math.max(b.hit, 0.4))}`).join(" ")}"/>`;
    buckets.forEach((b) => {
      svg += `<text x="${x(b.c)}" y="${H - 8}" font-size="10" text-anchor="middle">${b.c}%</text>`;
      if (b.n) svg += `<circle cx="${x(b.c)}" cy="${y(Math.max(b.hit, 0.4))}" r="${3 + Math.min(b.n, 20) / 4}" fill="var(--accent)"><title>${b.c}% confident: ${Math.round(b.hit * 100)}% right (${b.n} answers)</title></circle>`;
    });
    return svg + "</svg>";
  }

  function viewProgress() {
    const sessions = Object.values(S.days).filter((d) => d.done).length;
    const f = S.fermi;
    const mcBy = (t) => { const xs = S.mc.filter((m) => m.type === t); return pct(xs.filter((m) => m.ok).length, xs.length) + (xs.length ? ` <span class="muted small">(${xs.length})</span>` : ""); };
    const plans = Object.values(S.plans).filter((p) => p.checked);
    const items = plans.reduce((s, p) => s + p.items.length, 0);
    const itemsDone = plans.reduce((s, p) => s + p.items.filter((x) => x.done).length, 0);
    const its = plans.filter((p) => p.ifThen && typeof p.ifThen.done === "boolean");
    const mis = Object.values(S.missions).filter((m) => m.status === "tried" || m.status === "missed");
    const cards = Object.values(S.cards);
    const calOk = S.calib.filter((a) => a.ok).length;
    const avgConf = S.calib.length ? Math.round(S.calib.reduce((s, a) => s + a.conf, 0) / S.calib.length) : 0;
    const remind = S.settings.remind || "07:30";

    on("#home", "click", () => { view = "home"; render(); });
    on("#remind", "change", (e, el) => { S.settings.remind = el.value; save(); render(); });
    on("#gcal", "click", () => window.open(gcalLink(remind), "_blank"));
    on("#export", "click", exportData);
    on("#import", "change", importData);
    on("#reset", "click", () => {
      if (confirm("Erase all Sharp data on this phone? This can't be undone.")) { localStorage.removeItem(KEY); S = load(); view = "home"; render(); }
    });

    const journal = S.journal.slice().reverse().slice(0, 20).map((j) =>
      `<div class="list-item"><b>${esc(j.kind)}</b> <span class="muted small">${esc(j.d)}</span>${j.items.filter(([, v]) => v).map(([k, v]) => `<p class="small" style="margin:4px 0 0"><span class="muted">${esc(k)}:</span> ${esc(v)}</p>`).join("")}</div>`).join("");

    return `<div class="top"><div class="brand">Sharp<span>.</span></div><button class="iconbtn" id="home">Home</button></div>
      <h2>Progress</h2>
      <div class="stats">
        <div class="stat"><b>${streak()}</b><span>day streak</span></div>
        <div class="stat"><b>${bestStreak()}</b><span>best streak</span></div>
        <div class="stat"><b>${sessions}</b><span>sessions</span></div>
      </div>

      <div class="card"><h3>Calibration</h3>
        <p class="muted small">Dots on the dashed line mean your confidence is honest. Below it means overconfident.</p>
        ${S.calib.length ? calibChart() : ""}
        <p class="small">${S.calib.length ? `${S.calib.length} answers · ${pct(calOk, S.calib.length)} right at ${avgConf}% average confidence.` : "Your chart appears after your first calibration drill (Thursdays)."}${S.calib.length && S.calib.length < 30 ? " It gets reliable after about 30 answers." : ""}</p>
      </div>

      <div class="card"><h3>Thinking drills</h3>
        <div class="list-item">Fermi estimates within 2× <span style="float:right">${pct(f.filter((x) => x.ratio <= 2).length, f.length)}${f.length ? ` <span class="muted small">(${f.length})</span>` : ""}</span></div>
        <div class="list-item">Fermi estimates within 10× <span style="float:right">${pct(f.filter((x) => x.ratio <= 10).length, f.length)}</span></div>
        <div class="list-item">Argument checks right <span style="float:right">${mcBy("argument")}</span></div>
        <div class="list-item">Bias scenarios right <span style="float:right">${mcBy("bias")}</span></div>
        <div class="list-item">Puzzles right <span style="float:right">${mcBy("puzzle")}</span></div>
      </div>

      <div class="card"><h3>Planning and people</h3>
        <div class="list-item">Planned tasks completed <span style="float:right">${pct(itemsDone, items)}</span></div>
        <div class="list-item">If-then plans followed <span style="float:right">${pct(its.filter((p) => p.ifThen.done).length, its.length)}</span></div>
        <div class="list-item">People missions tried <span style="float:right">${mis.filter((m) => m.status === "tried").length} of ${mis.length}</span></div>
        <div class="list-item">Facts in review deck <span style="float:right">${cards.length} <span class="muted small">(${cards.filter((c) => c.box >= 3).length} well learned)</span></span></div>
      </div>

      ${journal ? `<div class="card"><details><summary>Pre-mortems and weekly reviews</summary>${journal}</details></div>` : ""}

      <div class="card"><h3>Daily reminder</h3>
        <p class="muted small">Pick a time that follows something you already do every day, like morning coffee.</p>
        <input type="time" id="remind" value="${esc(remind)}">
        <button class="btn secondary" id="gcal">Add a daily reminder in Google Calendar</button>
      </div>

      <div class="card"><h3>Your data</h3>
        <p class="muted small">Everything is stored only on this phone. Export a backup now and then.</p>
        <button class="btn secondary" id="export">Export backup</button>
        <label class="btn secondary" style="color:var(--ink);font-size:17px">Import backup<input type="file" id="import" accept="application/json" hidden></label>
        <button class="btn link" id="reset">Erase all data</button>
      </div>
      <p class="center muted small">Sharp v1 · ${CONTENT.facts.length} facts, ${CONTENT.fermi.length + CONTENT.calibration.length + CONTENT.argument.length + CONTENT.bias.length + CONTENT.puzzle.length} drills, ${CONTENT.social.length} people skills</p>`;
  }

  function gcalLink(time) {
    const [h, m] = time.split(":").map(Number);
    const start = new Date(); start.setDate(start.getDate() + 1); start.setHours(h, m, 0, 0);
    const end = new Date(start.getTime() + 10 * 60000);
    const f = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
    const url = location.href.split("#")[0].split("?")[0];
    const q = new URLSearchParams({
      action: "TEMPLATE", text: "Sharp: 10 minutes to think", dates: `${f(start)}/${f(end)}`,
      details: `Open Sharp: ${url}`, recur: "RRULE:FREQ=DAILY"
    });
    return "https://calendar.google.com/calendar/render?" + q.toString();
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(S, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sharp-backup-${today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
  }
  function importData(e) {
    const file = e.target.files[0];
    if (!file) return;
    file.text().then((txt) => {
      try {
        const data = JSON.parse(txt);
        if (!data || data.v !== 1 || !data.days) throw new Error("bad");
        S = Object.assign(blank(), data); save(); view = "home"; render();
      } catch (err) { alert("That file doesn't look like a Sharp backup."); }
    });
  }

  // ---------- boot ----------
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  view = "home";
  render();
  // Return to a fresh home screen when the date changes while the app sits open.
  let lastDay = today();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && today() !== lastDay) { lastDay = today(); view = "home"; render(); }
  });

  // Test hook (used only by automated checks).
  window.__sharp = { get state() { return S; }, addDays, today };
})();
