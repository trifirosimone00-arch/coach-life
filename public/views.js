/* Coach Life — schermate principali. */
"use strict";

const ALL_TABS = [
  { id: "oggi", label: "Oggi", icon: "today" },
  { id: "missioni", label: "Missioni", icon: "flag", mod: "missioni" },
  { id: "studio", label: "Studio", icon: "book", mod: ["studio", "lingue"] },
  { id: "corpo", label: "Corpo", icon: "dumbbell", mod: "corpo" },
  { id: "soldi", label: "Soldi", icon: "wallet", mod: "soldi" },
];
// Le sezioni seguono i moduli accesi; "tu" e "agenda" si aprono dall'alto.
function modOn(m) {
  const mods = S.data?.plan?.modules || {};
  return [].concat(m).some((x) => mods[x] !== false);
}
function visibleTabs() {
  return ALL_TABS.filter((t) => !t.mod || modOn(t.mod));
}
const TABS = [...ALL_TABS, { id: "tu" }, { id: "agenda" }];
const STATUS_LABEL = { done: "Fatto", skipped: "Saltato", started: "In corso", snoozed: "Rimandato" };

function render() {
  const app = $("#app");
  if (!S.token) {
    app.innerHTML = authView();
    return;
  }
  if (!S.data) {
    app.innerHTML = `<div class="screen plain hero-auth"><div class="spin"></div>${S.bootError ? `<p class="muted" style="text-align:center;margin-top:16px">${esc(S.bootError)}</p><div style="text-align:center;margin-top:12px"><button class="btn" data-act="reload">Riprova</button></div>` : ""}</div>`;
    return;
  }
  const step = S.data.profile.onboardingStep;
  if (!S.data.profile.onboarded) {
    if (step === "cards") app.innerHTML = cardsView();
    else if (step === "interview") app.innerHTML = interviewView();
    else if (step === "generating") app.innerHTML = generatingView();
    else if (step === "review") app.innerHTML = reviewView();
    else app.innerHTML = cardsView();
    afterRender();
    return;
  }
  const views = { oggi: homeView, agenda: agendaView, missioni: missionsView, studio: studyView, corpo: bodyView, soldi: moneyView, tu: meView };
  app.innerHTML = (views[S.tab] || homeView)() + fabHtml() + tabsHtml();
  afterRender();
}

function afterRender() {
  scrollThreads();
  const step = S.data?.profile?.onboardingStep;
  if (step === "generating") schedulePoll();
  if (S.tab === "studio" && S.data?.profile?.onboarded) autoLoadWord();
}

function tabsHtml() {
  return `<nav class="tabs" aria-label="Sezioni"><div class="tabs-inner">${visibleTabs().map(
    (t) => `<button class="tab${S.tab === t.id ? " on" : ""}" data-act="tab" data-tab="${t.id}" aria-current="${S.tab === t.id ? "page" : "false"}">${ic(t.icon)}<span>${t.label}</span></button>`
  ).join("")}</div></nav>`;
}

// ---------- Accesso ----------
function authView() {
  const reg = S.authMode === "register";
  return `<main class="screen plain hero-auth">
    <div class="brand"><img src="/icons/icon-192.png" alt=""><h2>Coach Life</h2></div>
    <p class="big-claim">Il coach che ti scrive all'orario giusto.</p>
    <p class="muted">Ti conosce, ti organizza la giornata, ti insegue finché non lo fai. E gli parli a voce.</p>
    <form class="stack" style="margin-top:28px" data-form="auth">
      <div class="seg"><button type="button" class="${reg ? "on" : ""}" data-act="authMode" data-mode="register">Crea account</button><button type="button" class="${!reg ? "on" : ""}" data-act="authMode" data-mode="login">Accedi</button></div>
      ${reg ? `<label class="field"><span>Nome</span><input class="input" name="name" autocomplete="given-name" required></label>` : ""}
      <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="email" required></label>
      <label class="field"><span>Password</span><input class="input" name="password" type="password" autocomplete="${reg ? "new-password" : "current-password"}" minlength="6" required></label>
      <button class="btn primary block" type="submit">${reg ? "Crea account" : "Accedi"}</button>
    </form>
  </main>`;
}

// ---------- Onboarding: schede ----------
function cardsView() {
  const secs = window.ONBOARDING;
  const i = Math.min(S.obIndex, secs.length - 1);
  const sec = secs[i];
  const a = S.obAnswers;
  const q = (x) => {
    const v = a[x.id];
    let input = "";
    if (x.type === "single" || x.type === "multi") {
      input = `<div class="chips">${x.options
        .map((o) => {
          const on = x.type === "multi" ? (v || []).includes(o) : v === o;
          return `<button type="button" class="chip${on ? " on" : ""}" data-act="obPick" data-q="${x.id}" data-type="${x.type}" data-v="${attr(o)}">${esc(o)}</button>`;
        })
        .join("")}</div>`;
    } else if (x.type === "textarea") {
      input = `<textarea class="input" data-ob="${x.id}" placeholder="${attr(x.placeholder || "")}">${esc(v || "")}</textarea>`;
    } else {
      const t = x.type === "number" ? "number" : x.type === "time" ? "time" : x.type === "date" ? "date" : "text";
      input = `<input class="input" type="${t}" ${t === "number" ? 'inputmode="decimal"' : ""} data-ob="${x.id}" value="${attr(v || "")}" placeholder="${attr(x.placeholder || "")}">`;
    }
    return `<div class="ob-q"><div class="q">${esc(x.label)}</div>${input}</div>`;
  };
  return `<main class="screen plain" style="padding-bottom:120px">
    <div class="ob-progress">${secs.map((_, k) => `<i class="${k <= i ? "on" : ""}"></i>`).join("")}</div>
    <p class="muted small">${i + 1} di ${secs.length}</p>
    <h1 style="margin-top:4px">${esc(sec.title)}</h1>
    ${sec.intro ? `<p class="muted" style="margin-top:8px">${esc(sec.intro)}</p>` : ""}
    ${sec.questions.map(q).join("")}
  </main>
  <div class="ob-foot"><div class="inner">
    ${i > 0 ? `<button class="btn ghost" data-act="obPrev">Indietro</button>` : ""}
    <button class="btn primary grow" data-act="obNext">${i === secs.length - 1 ? "Ora parliamo" : "Avanti"}</button>
  </div></div>`;
}

// ---------- Onboarding: intervista ----------
function interviewView() {
  return `<main class="screen" style="padding-bottom:calc(var(--dock-h) + var(--safe-b) + 30px)">
    <div class="topbar"><div><h1>Conosciamoci</h1><p class="muted small" style="margin-top:6px">Rispondi scrivendo o tenendo premuto il microfono. Più mi racconti, meglio ti organizzo.</p></div></div>
    <div data-thread="200" data-filter="interview">${threadHtml(200)}</div>
    <div class="card flat" style="margin-top:22px">
      <p class="small muted">Quando il coach ha capito tutto crea il piano da solo. Puoi anche chiudere tu l'intervista.</p>
      <div class="row" style="margin-top:10px"><button class="btn small" data-act="obGenerate">Ho finito, crea il piano</button><button class="btn small ghost" data-act="obBackCards">Rivedi le schede</button></div>
    </div>
  </main>${composerHtml({ id: "main", placeholder: "Rispondi al coach…", noTabs: true })}`;
}

let pollT = null;
function schedulePoll() {
  clearTimeout(pollT);
  pollT = setTimeout(async () => {
    if (S.data?.profile?.onboardingStep !== "generating") return;
    await refresh();
  }, 5000);
}

function generatingView() {
  const err = S.data.job?.status === "error";
  return `<main class="screen plain hero-auth" style="text-align:center">
    ${err ? "" : '<div class="spin"></div>'}
    <h1 style="margin-top:22px">${err ? "Qualcosa è andato storto" : "Sto costruendo la tua vita"}</h1>
    <p class="muted" style="margin-top:10px">${err ? "Il piano non è stato creato. Riprova: le tue risposte sono salve." : "Routine, schede, obiettivi, soldi. Ci vogliono un paio di minuti: puoi chiudere l'app, ti avviso io."}</p>
    ${err ? `<div style="margin-top:18px"><button class="btn primary" data-act="obGenerate">Riprova</button></div>` : ""}
  </main>`;
}

// ---------- Onboarding: revisione del piano ----------
function routineByDay(routine) {
  let html = "";
  for (let d = 1; d <= 7; d++) {
    const list = routine.filter((a) => a.days.includes(d)).sort((a, b) => toMin(a.start) - toMin(b.start));
    if (!list.length) continue;
    html += `<div class="routine-day"><h4>${DOW_LONG[d][0].toUpperCase() + DOW_LONG[d].slice(1)}</h4><ul class="timeline">${list
      .map((a) => `<li class="tl-item"><div class="tl-main"><span class="tl-time">${a.start}</span><span><span class="tl-title">${esc(a.title)}</span>${a.end ? `<span class="tl-sub"> · fino alle ${a.end}</span>` : ""}</span></div></li>`)
      .join("")}</ul></div>`;
  }
  return html || '<p class="muted">Nessuna attività.</p>';
}

function planOverview(plan) {
  const parts = [];
  if (plan.workouts?.length)
    parts.push(`<div class="card"><h3>Schede di allenamento</h3>${plan.workouts.map((w) => `<div style="margin-top:10px"><b>${esc(w.name)}</b> <span class="muted small">${esc(w.focus)}</span><p class="small muted">${w.exercises.map((e) => `${esc(e.name)} ${e.sets}×${esc(e.reps)}`).join(" · ")}</p></div>`).join("")}</div>`);
  if (plan.smoking?.active)
    parts.push(`<div class="card"><h3>Piano sigarette</h3><p class="muted small" style="margin-top:6px">Da ${plan.smoking.baseline} al giorno${plan.smoking.quitDate ? ` a zero entro il ${itDate(plan.smoking.quitDate, false)}` : ""}.</p><div class="chips" style="margin-top:10px">${plan.smoking.steps.map((s) => `<span class="pill">dal ${itDate(s.from, false)}: ${s.limit}</span>`).join("")}</div></div>`);
  const b = plan.budget || {};
  if (Object.keys(b.categories || {}).length || b.fixed?.length || b.savingsGoal)
    parts.push(`<div class="card"><h3>Soldi</h3>${Object.keys(b.categories || {}).length ? `<p class="small muted" style="margin-top:6px">Budget al mese: ${Object.entries(b.categories).map(([k, v]) => `${esc(k)} ${fmtEur(v)}`).join(" · ")}</p>` : ""}${b.fixed?.length ? `<p class="small muted" style="margin-top:6px">Fisse: ${b.fixed.map((f) => `${esc(f.title)} ${fmtEur(f.amount)} il ${f.day}`).join(" · ")}</p>` : ""}${b.savingsGoal ? `<p class="small" style="margin-top:6px">Obiettivo: ${esc(b.savingsGoal.title)} — ${fmtEur(b.savingsGoal.target)}</p>` : ""}</div>`);
  if (plan.study?.thesis || plan.study?.exams?.length)
    parts.push(`<div class="card"><h3>Studio</h3>${(plan.study.exams || []).map((e) => `<p class="small" style="margin-top:6px">${esc(e.name)}${e.date ? " · " + itDate(e.date, false) : ""}</p>`).join("")}${plan.study.thesis ? `<p class="small" style="margin-top:6px">${esc(plan.study.thesis.title)}${plan.study.thesis.deadline ? " · consegna " + itDate(plan.study.thesis.deadline, false) : ""} · ${plan.study.thesis.chapters.length} capitoli</p>` : ""}</div>`);
  if (plan.goals?.length)
    parts.push(`<div class="card"><h3>Obiettivi</h3>${plan.goals.map((g) => `<p style="margin-top:8px"><b>${esc(g.title)}</b>${g.deadline ? ` <span class="muted small">entro ${itDate(g.deadline, false)}</span>` : ""}</p><p class="small muted">${g.milestones.map((m) => esc(m.title)).join(" → ")}</p>`).join("")}</div>`);
  if (plan.languages?.length) parts.push(`<div class="card"><h3>Lingue</h3><p class="small muted" style="margin-top:6px">${plan.languages.map((l) => `${esc(l.name)} (${esc(l.level)})${l.goal ? ": " + esc(l.goal) : ""}`).join("<br>")}</p></div>`);
  return parts.join("");
}

function reviewView() {
  const p = S.data.plan;
  const lastPlanMsg = [...S.data.chat].reverse().find((m) => m.kind === "plan");
  return `<main class="screen">
    <h1>Il tuo piano</h1>
    ${lastPlanMsg ? `<div class="card" style="margin-top:14px"><div class="md">${md(lastPlanMsg.text)}</div></div>` : ""}
    <div class="section"><div class="section-head"><h2>La tua settimana</h2></div><div class="card">${routineByDay(p.routine)}</div></div>
    <div class="section stack">${planOverview(p)}</div>
    <div class="section card flat"><p class="small muted">Vuoi cambiare qualcosa? Dillo al coach qui sotto, a voce o scrivendo, e lo modifica subito.</p></div>
    <div class="section"><div data-thread="6" data-hide="interview">${threadHtml(6, (m) => m.kind !== "interview")}</div></div>
    <div class="section stack"><button class="btn primary block" data-act="obApprove">Approva e inizia</button><button class="btn ghost block" data-act="obGenerate">Rifai il piano da capo</button></div>
  </main>${composerHtml({ placeholder: "Es. sposta la palestra alle 19…" })}`;
}

// ---------- Oggi ----------
function currentItem(items) {
  const m = nowMinutes();
  const open = items.filter((i) => i.kind !== "morning" && !["done", "skipped"].includes(i.state?.status));
  const inProgress = open.find((i) => i.state?.status === "started");
  if (inProgress) return { item: inProgress, when: "now" };
  const nowItem = open.find((i) => {
    const s = toMin(i.start), e = toMin(i.end) ?? s + 30;
    return s !== null && m >= s - 5 && m < e;
  });
  if (nowItem) return { item: nowItem, when: "now" };
  const late = open.find((i) => toMin(i.start) !== null && toMin(i.start) < m && i.state?.status !== "snoozed" && m - toMin(i.start) < 180);
  const next = open.find((i) => toMin(i.start) >= m) || open.find((i) => i.state?.status === "snoozed");
  if (late && (!next || toMin(next.start) - m > 20)) return { item: late, when: "late" };
  return next ? { item: next, when: "next" } : null;
}

function itemRow(it, date) {
  const st = it.state?.status;
  const cur = S._currentId === it.id;
  return `<li class="tl-item${st === "done" ? " done" : ""}${cur ? " current" : ""}">
    <button class="tl-main" data-act="openItem" data-id="${it.id}" data-date="${date}">
      <span class="tl-time">${it.start || "—"}</span>
      <span><span class="tl-title">${esc(it.title)}</span>${st && st !== "done" ? ` <span class="pill ${st === "skipped" ? "bad" : st === "started" ? "now" : ""}">${STATUS_LABEL[st]}</span>` : ""}${it.location ? `<span class="tl-sub"> · ${esc(it.location)}</span>` : ""}</span>
    </button>
    <button class="check ${st === "done" ? "done" : st === "skipped" ? "skipped" : ""}" data-act="quickDone" data-id="${it.id}" data-date="${date}" aria-label="Segna come fatto">${st === "skipped" ? ic("x") : ic("check")}</button>
  </li>`;
}

// Colore dell'area di un'attività
function catColor(cat) {
  return `var(--c-${cat || "altro"}, var(--c-altro))`;
}

// Anello colorato con valore al centro
function statRing({ value, max, color, center, label, warn = false, act = "", extra = "" }) {
  const p = max ? Math.max(0, Math.min(1, value / max)) : 0;
  const r = 26, c = 2 * Math.PI * r;
  return `<button class="ring-stat" ${act ? `data-act="${act}"` : ""} ${extra}>
    <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" stroke="var(--s3)" stroke-width="7" fill="none"/>
    <circle cx="32" cy="32" r="${r}" stroke="${warn ? "var(--bad)" : color}" stroke-width="7" fill="none" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - p)).toFixed(1)}" transform="rotate(-90 32 32)"/></svg>
    <span class="rs-center">${center}</span><span class="rs-label">${label}</span></button>`;
}

// Timeline verticale della giornata a blocchi colorati.
// I tratti liberi lunghi vengono compressi in una fascia "Tempo libero".
function timelineHtml(items, date) {
  const list = items.filter((i) => i.kind !== "morning" && toMin(i.start) !== null);
  if (!list.length) return `<div class="card empty"><h3>Giornata libera</h3><p class="small">Dimmi cosa devi fare e lo organizzo io.</p></div>`;
  const isToday = date === S.data.today;
  const nowM = nowMinutes();
  const starts = list.map((i) => toMin(i.start));
  const ends = list.map((i) => Math.max(toMin(i.end) ?? toMin(i.start) + 30, toMin(i.start) + 20));
  const t0 = Math.floor(Math.min(...starts) / 60) * 60;
  const t1 = Math.ceil(Math.max(...ends) / 60) * 60;
  const PX = 1.3, GAP = 90, FREE_H = 46;
  // tratti occupati uniti
  const iv = list.map((_, k) => [starts[k], ends[k]]).sort((a, b) => a[0] - b[0]);
  const busy = [];
  for (const [a, b] of iv) {
    const last = busy[busy.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else busy.push([a, b]);
  }
  // segmenti: normali o liberi compressi
  const segs = [];
  let cur = t0;
  const pushFree = (a, b) => {
    if (b - a > GAP) {
      segs.push({ a, b: a + 15, c: false });
      segs.push({ a: a + 15, b: b - 15, c: true });
      segs.push({ a: b - 15, b, c: false });
    } else if (b > a) segs.push({ a, b, c: false });
  };
  for (const [a, b] of busy) {
    pushFree(cur, a);
    segs.push({ a, b, c: false });
    cur = b;
  }
  pushFree(cur, t1);
  let y = 0;
  for (const sg of segs) {
    sg.y = y;
    y += sg.c ? FREE_H : (sg.b - sg.a) * PX;
  }
  const H = y;
  const Y = (m) => {
    const sg = segs.find((x) => m >= x.a && m <= x.b) || segs[segs.length - 1];
    return sg.c ? sg.y + ((m - sg.a) / (sg.b - sg.a)) * FREE_H : sg.y + (m - sg.a) * PX;
  };
  let hours = "";
  for (let h = t0; h <= t1; h += 60) {
    const sg = segs.find((x) => h >= x.a && h <= x.b);
    if (!sg || sg.c) continue;
    hours += `<div class="tl-hour" style="top:${Y(h).toFixed(0)}px"><span>${String((h / 60) % 24).padStart(2, "0")}</span></div>`;
  }
  const free = segs
    .filter((x) => x.c)
    .map((x) => {
      const mins = x.b - x.a + 30;
      const hh = Math.floor(mins / 60), mm = mins % 60;
      return `<div class="tl-free" style="top:${x.y.toFixed(0)}px;height:${FREE_H}px"><span>Tempo libero · ${hh ? hh + "h" : ""}${mm ? " " + mm + "'" : ""}</span></div>`;
    })
    .join("");
  const laneEnd = [0, 0];
  const blocks = list
    .map((it, k) => {
      const s = starts[k], e = ends[k];
      const lane = s < laneEnd[0] ? 1 : 0;
      laneEnd[lane] = e;
      const top = Y(s);
      const hgt = Math.max(Y(e) - top - 4, 46);
      const st = it.state?.status || "";
      const curr = isToday && S._currentId === it.id;
      const compact = hgt < 58;
      return `<div class="tl-block ${st}${curr ? " current" : ""}${lane ? " lane2" : ""}${compact ? " compact" : ""}" style="top:${top.toFixed(0)}px;height:${hgt.toFixed(0)}px;--c:${catColor(it.category)}">
        <button class="tb-main" data-act="openItem" data-id="${it.id}" data-date="${date}">
          <span class="tb-time">${it.start}${it.end && !compact ? "–" + it.end : ""}${st && st !== "done" ? ` · ${STATUS_LABEL[st]}` : ""}</span>
          <b>${esc(it.title)}</b>${hgt > 70 && it.location ? `<span class="tb-sub">${esc(it.location)}</span>` : ""}
        </button>
        <button class="tb-check" data-act="quickDone" data-id="${it.id}" data-date="${date}" aria-label="Segna come fatto">${st === "skipped" ? ic("x") : ic("check")}</button>
      </div>`;
    })
    .join("");
  const nowLine = isToday && nowM >= t0 && nowM <= t1 ? `<div class="tl-now" style="top:${Y(nowM).toFixed(0)}px"></div>` : "";
  return `<div class="day-tl" style="height:${(H + 8).toFixed(0)}px">${hours}${free}${blocks}${nowLine}</div>`;
}

// Barra in alto: titolo a sinistra, agenda e profilo a destra.
function topbarHtml(title, sub = "") {
  const d = S.data;
  const initial = (d.profile.name || d.profile.email || "?").trim()[0]?.toUpperCase() || "?";
  return `<header class="topbar">
    <div><p class="date">${sub}</p><h1>${title}</h1></div>
    <div class="row" style="gap:8px;flex-wrap:nowrap">
      <button class="icon-btn" data-act="tab" data-tab="agenda" aria-label="Agenda della settimana">${ic("agenda")}</button>
      <button class="avatar${S.tab === "tu" ? " on" : ""}" data-act="tab" data-tab="tu" aria-label="Il tuo profilo">${esc(initial)}</button>
    </div>
  </header>`;
}

// Stato di una missione rispetto alla tabella di marcia (come nel server).
function missionStatus(m, today) {
  const steps = m.steps || [];
  const total = steps.length;
  const done = steps.filter((s) => s.done).length;
  const expected = steps.filter((s) => s.due && s.due <= today).length;
  const next = steps.find((s) => !s.done) || null;
  const firstLate = steps.find((s) => !s.done && s.due && s.due < today);
  const daysLate = firstLate ? daysBetween(firstLate.due, today) : 0;
  const daysLeft = m.deadline ? daysBetween(today, m.deadline) : null;
  let state = "inLinea";
  if (m.done || (total && done === total)) state = "fatta";
  else if (daysLate > 0) state = "indietro";
  else if (done > expected) state = "avanti";
  return { total, done, expected, next, daysLate, daysLeft, state, pct: total ? Math.round((done / total) * 100) : 0 };
}
function missionLabel(st) {
  if (st.state === "fatta") return `<span class="ms-state ok">Compiuta</span>`;
  if (st.state === "indietro") return `<span class="ms-state bad">Indietro di ${st.daysLate} ${st.daysLate === 1 ? "giorno" : "giorni"}</span>`;
  if (st.state === "avanti") return `<span class="ms-state ok">Avanti</span>`;
  return `<span class="ms-state ok">In linea</span>`;
}

function homeView() {
  const d = S.data;
  const items = d.todayItems.filter((i) => i.kind !== "morning");
  const cur = currentItem(d.todayItems);
  S._currentId = cur?.item?.id;
  const g = d.game;
  const name = d.profile.name;
  const doneN = items.filter((i) => i.state?.status === "done").length;

  let nowCard = "";
  if (cur) {
    const it = cur.item;
    const st = it.state?.status;
    const label = cur.when === "now" ? (st === "started" ? "In corso" : "Adesso") : cur.when === "late" ? "In ritardo" : st === "snoozed" ? "Rimandata" : "Prossima";
    const actions =
      st === "started"
        ? `<button class="btn now" data-act="activityMode" data-id="${it.id}">${ic("play")}Vai</button><button class="btn" data-act="openItem" data-id="${it.id}" data-date="${d.today}" data-end="1">${ic("check")}Fatto</button><button class="btn" data-act="skipItem" data-id="${it.id}">${ic("skip")}Salta</button>`
        : `<button class="btn ${cur.when === "next" ? "primary" : "now"}" data-act="startItem" data-id="${it.id}">${ic("play")}Inizia</button><button class="btn" data-act="snoozeItem" data-id="${it.id}">${ic("snooze")}Rimanda</button><button class="btn" data-act="skipItem" data-id="${it.id}">${ic("skip")}Salta</button>`;
    nowCard = `<section class="now-card" style="--c:${catColor(it.category)}">
      <div class="label${cur.when === "next" ? " later" : ""}">${label}</div>
      <div class="now-time">${it.start || "--:--"}${it.end ? `<small>– ${it.end}</small>` : ""}</div>
      <button class="now-title" data-act="openItem" data-id="${it.id}" data-date="${d.today}" style="text-align:left">${esc(it.title)}</button>
      ${it.moved ? `<p class="small" style="margin-top:4px;color:var(--now)">Spostata dalle ${esc(it.moved.from)}${it.moved.short ? " · versione corta" : ""}</p>` : ""}
      ${it.notes ? `<p class="muted small" style="margin-top:4px">${esc(it.notes)}</p>` : ""}
      <div class="now-actions">${actions}</div>
    </section>`;
  } else {
    nowCard = `<section class="now-card"><div class="label later">Giornata</div><div class="now-title" style="margin-top:10px">${items.length ? "Hai chiuso tutto per oggi." : "Niente in agenda oggi."}</div><p class="muted small" style="margin-top:6px">${items.length ? `${doneN} su ${items.length} fatte. Serie: ${g.streak} giorni.` : "Tocca il coach e dimmi cosa devi fare."}</p></section>`;
  }

  const pushBanner = !d.pushDevices
    ? `<button class="banner" data-act="enablePush" style="width:100%;text-align:left">${ic("bell")}<span><b>Attiva le notifiche</b><br><span class="small muted">Senza notifiche non posso scriverti all'orario giusto.</span></span></button>`
    : "";
  // Proposte: quelle di oggi parlano come il coach (Sì / Cambia), quelle sulla routine restano da approvare
  const props = d.pending
    .map((p) =>
      p.kind === "today"
        ? `<div class="coach-card"><p class="cc-who">${ic("coach")}Coach</p><p>${esc(p.summary)}</p><div class="row" style="margin-top:10px"><button class="btn small primary grow" data-act="proposal" data-id="${p.id}" data-accept="1">Sì</button><button class="btn small grow" data-act="changeProposal" data-id="${p.id}">Cambia</button></div></div>`
        : `<div class="proposal"><p class="small" style="color:var(--now);font-weight:600">Proposta del coach</p><p style="margin-top:4px">${esc(p.summary)}</p><div class="row" style="margin-top:10px"><button class="btn small primary" data-act="proposal" data-id="${p.id}" data-accept="1">Approva</button><button class="btn small ghost" data-act="proposal" data-id="${p.id}">No grazie</button></div></div>`
    )
    .join("");
  const checkinDue = d.todayItems.find((i) => i.kind === "checkin" && i.state?.status !== "done" && toMin(i.start) <= nowMinutes());
  const lastCoach = [...d.chat].reverse().find((m) => m.role !== "user" && m.kind !== "interview");

  // Missioni in corso: stato e prossima tappa
  const missions = modOn("missioni") ? (d.plan.missions || []).filter((m) => !m.done).slice(0, 4) : [];
  const missionGrid = missions.length
    ? `<section><div class="section-head" style="margin-bottom:8px"><h2 style="font-size:18px">Missioni</h2><button class="link small" data-act="tab" data-tab="missioni">Tutte</button></div><div class="grid2">${missions
        .map((m) => {
          const st = missionStatus(m, d.today);
          return `<button class="ms-mini" data-act="tab" data-tab="missioni"><b>${esc(m.title)}</b>${missionLabel(st)}<span class="tiny muted">${st.next ? esc(st.next.title) : "Tutte le tappe fatte"}</span></button>`;
        })
        .join("")}</div></section>`
    : "";

  return `<main class="screen">
    ${topbarHtml(name ? "Ciao " + esc(name) : "Ciao", itDate(d.today))}
    <div class="stack">
      ${pushBanner}
      ${nowCard}
      ${props}
      ${d.dayOff ? `<div class="banner">${ic("moon")}<span><b>Giornata no attiva</b><br><span class="small muted">Niente solleciti oggi. Fai il minimo, domani si riparte.</span> <button class="link small" data-act="dayOff" data-on="0">Disattiva</button></span></div>` : ""}
      ${checkinDue ? `<button class="btn now block" data-act="checkin">Fai il bilancio della giornata</button>` : ""}
      ${missionGrid}
      ${lastCoach ? `<button class="coach-peek" data-act="openSheet" data-sheet="chat"><span class="cp-dot">${ic("coach")}</span><span class="cp-text">${esc(plainForSpeech(lastCoach.text).slice(0, 140))}</span></button>` : ""}
      <div class="quick">
        <button class="q-btn" data-act="quickLog">${ic("plus")}<span>Registra</span></button>
        <button class="q-btn" data-act="openSheet" data-sheet="taskForm">${ic("agenda")}<span>Impegno</span></button>
        ${d.plan.smoking?.active && modOn("fumo") ? `<button class="q-btn" data-act="craving">${ic("flame")}<span>Voglia</span></button>` : ""}
        <button class="q-btn" data-act="dayOff" data-on="${d.dayOff ? "0" : "1"}">${ic("moon")}<span>${d.dayOff ? "Riprendo" : "Giornata no"}</span></button>
      </div>
    </div>
    <section class="section">
      <div class="section-head"><h2>La tua giornata</h2><span class="muted small">${doneN}/${items.length} fatte</span></div>
      ${timelineHtml(d.todayItems, d.today)}
    </section>
  </main>`;
}

function fabHtml() {
  return `<button class="fab" aria-label="Coach: tocca per scrivere, tieni premuto per parlare">${ic("coach")}<span class="fab-mic">${ic("mic")}</span></button>`;
}

// ---------- Agenda ----------
function agendaView() {
  const d = S.data;
  const date = d.date;
  const week = d.week;
  const dayData = week.find((w) => w.date === date) || { items: [] };
  const undated = d.plan.tasks.filter((t) => !t.date && !t.done);
  const dayStrip = `<div class="row between" style="margin-bottom:8px"><button class="icon-btn" data-act="weekShift" data-n="-7" aria-label="Settimana precedente">${ic("back")}</button><span class="muted small">${itDate(week[0].date, false)} – ${itDate(week[6].date, false)}</span><button class="icon-btn" data-act="weekShift" data-n="7" aria-label="Settimana successiva">${ic("chev")}</button></div>
    <div class="days">${week
      .map((w) => `<button class="day-btn${w.date === date ? " on" : ""}${w.date === d.today ? " today" : ""}" data-act="pickDate" data-date="${w.date}"><small>${DOW_SHORT[dowOf(w.date)]}</small><b>${Number(w.date.slice(8))}</b><span class="dots">${w.items.slice(0, 5).map(() => "<i></i>").join("")}</span></button>`)
      .join("")}</div>`;
  const dayList = timelineHtml(dayData.items, date);
  const weekGrid = `<div class="week-grid">${week
    .map((w) => `<div class="week-col"><h4 class="${w.date === d.today ? "today" : ""}">${DOW_SHORT[dowOf(w.date)]} ${Number(w.date.slice(8))}</h4>${w.items
      .filter((i) => i.kind !== "morning")
      .map((i) => `<button class="wk-item${i.state?.status === "done" ? " done" : ""}" data-act="openItem" data-id="${i.id}" data-date="${w.date}" style="width:100%;text-align:left"><b>${i.start || ""}</b>${esc(i.title)}</button>`)
      .join("")}</div>`)
    .join("")}</div>`;
  return `<main class="screen">
    <header class="topbar"><div><p class="date">${date === d.today ? "Oggi" : itDate(date)}</p><h1>Agenda</h1></div>
      <div class="seg" style="width:170px"><button class="${S.agendaView === "day" ? "on" : ""}" data-act="agendaView" data-v="day">Giorno</button><button class="${S.agendaView === "week" ? "on" : ""}" data-act="agendaView" data-v="week">Settimana</button></div></header>
    ${dayStrip}
    <div class="section" style="margin-top:16px">${S.agendaView === "week" ? weekGrid : dayList}</div>
    <div class="row" style="margin-top:12px"><button class="btn block" data-act="openSheet" data-sheet="taskForm" data-date="${date}">${ic("plus")}Aggiungi impegno</button></div>
    <section class="section"><div class="section-head"><h2>Da fare</h2><span class="muted small">senza data</span></div>
      ${undated.length ? `<div class="card" style="padding:4px 12px"><ul class="timeline">${undated
        .map((t) => `<li class="tl-item"><button class="tl-main" data-act="openSheet" data-sheet="taskForm" data-id="${t.id}"><span class="tl-time">${t.priority === "alta" ? "!" : "·"}</span><span><span class="tl-title">${esc(t.title)}</span><span class="tl-sub">${t.area ? " · " + esc(t.area) : ""}${t.deadline ? " · entro " + itDate(t.deadline, false) : ""}</span></span></button><button class="check" data-act="taskDone" data-id="${t.id}" aria-label="Fatto">${ic("check")}</button></li>`)
        .join("")}</ul></div>` : `<p class="muted small">Niente in sospeso. Commissioni, task di lavoro, cose di casa: dille al coach e le metto qui o in agenda.</p>`}
    </section>
  </main>`;
}

// ---------- Lingue ----------
function langCode(l) {
  const map = { en: "en-US", es: "es-ES", fr: "fr-FR", de: "de-DE", pt: "pt-PT" };
  return map[l] || l;
}
let wordLoading = false;
function autoLoadWord() {
  const code = S.learnLang;
  if (!code || wordLoading) return;
  const L = S.data.learn?.[code];
  if (L?.word?.date === S.data.today) return;
  wordLoading = true;
  api("/api/learn", { method: "POST", body: { kind: "word", lang: code } })
    .then((r) => setData(r.state))
    .catch(() => {})
    .finally(() => (wordLoading = false));
}
