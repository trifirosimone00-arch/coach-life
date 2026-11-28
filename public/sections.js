/* Coach Life — sezioni Missioni, Studio, Corpo, Soldi e Tu, con i loro fogli. */
"use strict";

const KIND_LABEL = { esame: "Esame", tesi: "Tesi", lingua: "Lingua", corpo: "Corpo", lavoro: "Lavoro", soldi: "Soldi", altro: "Altro" };
const PHASE_LABEL = { limitata: "Fase limitata", recupero: "Recupero", completa: "Allenamento completo" };
const GOAL_LABEL = { massa: "Mettere massa", dimagrire: "Dimagrire", forma: "Tornare in forma", fiato: "Fiato e resistenza", salute: "Salute" };
const INCOME_CATS = ["lavoro", "clienti", "progetti", "regali", "altro"];
const shortDate = (date) => (date ? itDate(date, false) : "");
const sumOf = (a) => a.reduce((x, y) => x + (Number(y) || 0), 0);
const loadingBtn = (key, label, busyLabel) => (S.busy?.[key] ? `<span class="spin-s"></span>${busyLabel}` : label);

// ---------- Missioni ----------
function missionCard(m) {
  const d = S.data;
  const st = missionStatus(m, d.today);
  const open = S.openMission === m.id;
  const next = st.next;
  return `<div class="card mission">
    <div class="row between" style="align-items:flex-start;flex-wrap:nowrap">
      <div><p class="tiny muted">${KIND_LABEL[m.kind] || "Missione"}${m.deadline ? ` · scadenza ${shortDate(m.deadline)}` : ""}</p><h3 style="margin-top:2px">${esc(m.title)}</h3></div>
      ${st.daysLeft !== null && st.state !== "fatta" ? `<div class="num" style="font-size:28px;font-weight:700;line-height:1;text-align:right">${Math.max(0, st.daysLeft)}<span class="faint" style="font-size:13px"> gg</span></div>` : ""}
    </div>
    <div class="row between" style="margin-top:10px">${missionLabel(st)}<span class="small muted">${st.done}/${st.total} tappe</span></div>
    <div class="bar ${st.state === "indietro" ? "bad" : "ok"}" style="margin-top:8px"><i style="width:${st.pct}%"></i></div>
    ${m.why ? `<p class="small muted" style="margin-top:10px">${esc(m.why)}</p>` : ""}
    ${next ? `<div class="inset next-step" style="margin-top:12px"><div><p class="tiny muted">Prossima tappa${next.due ? " · entro " + shortDate(next.due) : ""}</p><p style="margin-top:2px">${esc(next.title)}</p></div><button class="btn small primary" data-act="missionStep" data-m="${m.id}" data-s="${next.id}" data-done="1">Fatta</button></div>` : ""}
    ${st.state === "indietro" ? `<button class="btn small block" style="margin-top:10px" data-act="missionReplan" data-m="${m.id}">${loadingBtn("replan-" + m.id, "Ricalcola le tappe da oggi", "Ricalcolo le tappe…")}</button>` : ""}
    <button class="link small" style="margin-top:12px" data-act="toggleMission" data-m="${m.id}">${open ? "Nascondi le tappe" : "Tutte le tappe"}</button>
    ${open ? `<div style="margin-top:6px">${m.steps
      .map((x) => `<button class="list-btn" data-act="missionStep" data-m="${m.id}" data-s="${x.id}" style="padding:9px 2px"><span><span class="${x.done ? "faint" : ""}" style="${x.done ? "text-decoration:line-through" : ""}">${esc(x.title)}</span>${x.due ? `<br><span class="tiny ${!x.done && x.due < d.today ? "" : "muted"}" style="${!x.done && x.due < d.today ? "color:var(--bad)" : ""}">${shortDate(x.due)}</span>` : ""}</span><span class="check ${x.done ? "done" : ""}" style="width:26px;height:26px;flex:none">${ic("check")}</span></button>`)
      .join("")}
      <div class="row" style="margin-top:12px"><button class="btn small ghost" data-act="askMission" data-m="${m.id}">${ic("coach")}Chiedi al coach</button><button class="btn small ghost" data-act="missionDelete" data-m="${m.id}">${ic("trash")}Elimina</button></div></div>` : ""}
  </div>`;
}

function thesisCard(th) {
  const d = S.data;
  const paras = th.chapters.flatMap((c) => c.paragraphs);
  const doneP = paras.filter((x) => x.done).length;
  const left = th.deadline ? daysBetween(d.today, th.deadline) : null;
  return `<div class="card"><div class="row between"><h3>${esc(th.title)}</h3>${left !== null ? `<span class="pill ${left < 14 ? "bad" : "now"}">${left} giorni</span>` : ""}</div>
    <div class="bar ok" style="margin-top:12px"><i style="width:${paras.length ? (doneP / paras.length) * 100 : 0}%"></i></div>
    <p class="small muted" style="margin-top:6px">${doneP}/${paras.length} paragrafi</p>
    ${th.chapters.map((c, ci) => `<div style="margin-top:12px"><b>${esc(c.title)}</b>${c.paragraphs.map((x, pi) => `<button class="list-btn" data-act="toggleThesis" data-c="${ci}" data-p="${pi}" style="padding:9px 2px"><span class="${x.done ? "faint" : ""}" style="${x.done ? "text-decoration:line-through" : ""}">${esc(x.title)}</span><span class="check ${x.done ? "done" : ""}" style="width:24px;height:24px">${ic("check")}</span></button>`).join("")}</div>`).join("")}
    <button class="btn small ghost" style="margin-top:10px" data-act="editSection" data-section="study">Modifica capitoli</button></div>`;
}

function missionsView() {
  const d = S.data;
  const ms = d.plan.missions || [];
  const active = ms.filter((m) => !m.done);
  const done = ms.filter((m) => m.done);
  const goals = d.plan.goals || [];
  return `<main class="screen">${topbarHtml("Missioni", "Obiettivi con scadenza")}
    <div class="stack">
      ${active.length ? active.map(missionCard).join("") : `<div class="card empty"><h3>Nessuna missione</h3><p class="small">Un esame, la tesi, un trasferimento, la forma fisica: dai una scadenza e il coach la divide in tappe all'indietro fino a oggi.</p></div>`}
      <button class="btn primary block" data-act="openMissionForm">${ic("plus")}Nuova missione</button>
      ${d.plan.study?.thesis ? `<div class="section-head" style="margin-top:12px"><h2>Capitoli della tesi</h2></div>${thesisCard(d.plan.study.thesis)}` : ""}
      ${goals.length ? `<div class="section-head" style="margin-top:12px"><h2>Obiettivi</h2><button class="link" data-act="editSection" data-section="goals">Modifica</button></div>${goals
        .map((gl, gi) => {
          const n = gl.milestones.filter((x) => x.done).length;
          return `<div class="card"><div class="row between"><b>${esc(gl.title)}</b><span class="small muted">${n}/${gl.milestones.length}</span></div>${gl.milestones.map((x, mi) => `<button class="list-btn" data-act="toggleMilestone" data-g="${gi}" data-m="${mi}" style="padding:8px 2px"><span class="small ${x.done ? "faint" : ""}" style="${x.done ? "text-decoration:line-through" : ""}">${esc(x.title)}</span><span class="check ${x.done ? "done" : ""}" style="width:24px;height:24px">${ic("check")}</span></button>`).join("")}</div>`;
        })
        .join("")}` : ""}
      ${done.length ? `<div class="section-head" style="margin-top:12px"><h2>Compiute</h2></div>${done.map((m) => `<div class="card row between"><span>${esc(m.title)}</span><span class="pill ok">Compiuta</span></div>`).join("")}` : ""}
    </div></main>`;
}

// ---------- Studio ----------
function courseRow(c) {
  if (c.kind === "link")
    return `<div class="card row between" style="flex-wrap:nowrap"><div><p class="tiny muted">Corso esterno</p><h3>${esc(c.title)}</h3>${c.goal ? `<p class="small muted">${esc(c.goal)}</p>` : ""}</div><div class="row" style="flex-wrap:nowrap;gap:6px"><a class="btn small primary" href="${attr(c.url)}" target="_blank" rel="noopener">Apri</a><button class="icon-btn" data-act="courseDelete" data-id="${c.id}" aria-label="Rimuovi">${ic("trash")}</button></div></div>`;
  if (c.status === "building" || c.status === "questions")
    return `<div class="card"><p class="tiny muted">Carica e studia</p><h3>${esc(c.title || "Nuovo corso")}</h3><div class="row" style="margin-top:10px;gap:10px"><span class="spin-s"></span><span class="small muted">${c.status === "questions" ? `Preparo i quiz: unità ${c.progressBuild || 0} di ${c.units.length}` : "Leggo il materiale e lo divido in unità…"}</span></div><p class="tiny muted" style="margin-top:6px">Ci vogliono alcuni minuti: ti avviso con una notifica.</p></div>`;
  if (c.status === "error")
    return `<div class="card"><h3>${esc(c.title || "Corso")}</h3><p class="small" style="color:var(--bad);margin-top:6px">Non sono riuscito a preparare il corso.</p><div class="row" style="margin-top:10px"><button class="btn small primary" data-act="courseRetry" data-id="${c.id}">Riprova</button><button class="btn small ghost" data-act="courseDelete" data-id="${c.id}">Elimina</button></div></div>`;
  const passed = c.units.filter((u) => (u.best ?? 0) >= 0.6).length;
  const left = c.examDate ? daysBetween(S.data.today, c.examDate) : null;
  return `<button class="card course-row" data-act="openCourse" data-id="${c.id}"><div class="row between" style="flex-wrap:nowrap"><div style="text-align:left"><p class="tiny muted">Carica e studia${left !== null && left >= 0 ? ` · esame tra ${left} gg` : ""}</p><h3>${esc(c.title)}</h3></div>${ic("chev")}</div>
    <div class="bar ok" style="margin-top:10px"><i style="width:${c.units.length ? (passed / c.units.length) * 100 : 0}%"></i></div><p class="small muted" style="margin-top:6px;text-align:left">${passed}/${c.units.length} unità superate</p></button>`;
}

function languageBlock() {
  const d = S.data;
  const langs = d.plan.languages || [];
  if (!modOn("lingue")) return "";
  if (!langs.length)
    return `<div class="section-head" style="margin-top:12px"><h2>Lingue</h2></div><div class="card empty"><h3>Nessuna lingua</h3><p class="small">Aggiungi la lingua che vuoi imparare, il tuo livello e l'obiettivo.</p><button class="btn small primary" style="margin-top:10px" data-act="editSection" data-section="languages">Aggiungi lingua</button></div>`;
  const code = S.learnLang || langs[0].code;
  const L = langs.find((l) => l.code === code) || langs[0];
  const data = d.learn?.[code] || {};
  const path = data.path;
  const lessons = data.lessons || {};
  const nextLesson = path?.lessons.find((x) => !lessons[x.n]?.done);
  const doneLessons = path ? path.lessons.filter((x) => lessons[x.n]?.done).length : 0;
  const deck = data.deck || [];
  const due = deck.filter((c) => !c.due || c.due <= d.today);
  const w = data.word?.date === d.today ? data.word : null;
  return `<div class="lang-head"><h2>${esc(L.name)}</h2><p class="small muted">Livello ${esc(L.level)}${L.goal ? " · " + esc(L.goal) : ""}</p></div>
    ${langs.length > 1 ? `<div class="seg" style="margin-bottom:10px">${langs.map((l) => `<button class="${l.code === code ? "on" : ""}" data-act="learnLang" data-code="${l.code}">${esc(l.name)}</button>`).join("")}</div>` : ""}
    ${path
      ? `<div class="now-card" style="--c:var(--c-lingua)"><div class="label later">Percorso · ${doneLessons}/${path.lessons.length} lezioni</div>
          ${nextLesson ? `<div class="now-title" style="margin-top:8px">Lezione ${nextLesson.n}: ${esc(nextLesson.title)}</div>${nextLesson.situation ? `<p class="small muted" style="margin-top:4px">${esc(nextLesson.situation)}</p>` : ""}<div class="now-actions"><button class="btn primary" data-act="openLesson" data-n="${nextLesson.n}">${ic("play")}Inizia la lezione</button><button class="btn" data-act="openSheet" data-sheet="pathList">Tutte</button></div>` : `<div class="now-title" style="margin-top:8px">Percorso completato</div>`}
        </div>
        <div class="section-head" style="margin-top:6px"><h3>Conversazioni a voce</h3><span class="tiny muted">il coach fa l'altra persona</span></div>
        <div class="grid2">${path.scenarios.map((sc) => `<button class="ms-mini" data-act="openRoleplay" data-id="${sc.id}"><b>${esc(sc.title)}</b><span class="tiny muted">con: ${esc(sc.role)}</span></button>`).join("")}</div>`
      : `<div class="card"><h3>Il tuo percorso di ${esc(L.name)}</h3><p class="small muted" style="margin-top:6px">30 lezioni brevi dal tuo livello${L.goal ? " fino all'obiettivo: " + esc(L.goal) : ""}, più conversazioni a voce nelle situazioni vere.</p><button class="btn primary block" style="margin-top:12px" data-act="loadPath">${loadingBtn("path", "Crea il mio percorso", "Preparo il percorso…")}</button></div>`}
    <div class="stat-row" style="grid-template-columns:1fr 1fr;margin-top:10px">
      <button class="stat" data-act="openSheet" data-sheet="cards" style="text-align:left"><div class="v">${due.length}</div><div class="k">flashcard da ripassare</div></button>
      <button class="stat" data-act="openSheet" data-sheet="quiz" style="text-align:left"><div class="v">${data.quiz?.result ? `${data.quiz.result.score}<small>/${data.quiz.result.total}</small>` : "–"}</div><div class="k">quiz della settimana</div></button>
    </div>
    ${w ? `<div class="card" style="margin-top:10px"><div class="row between"><div><p class="tiny muted">Parola del giorno</p><p style="font-family:var(--display);font-size:24px;font-weight:600">${esc(w.word)}</p></div><button class="icon-btn" data-act="say" data-text="${attr(w.word + ". " + w.example)}" data-lang="${langCode(code)}" aria-label="Ascolta">${ic("speaker")}</button></div><p class="small">${esc(w.translation)}${w.pronunciation ? ` <span class="faint">· ${esc(w.pronunciation)}</span>` : ""}</p><p class="small muted" style="margin-top:6px">${esc(w.example)}</p></div>` : ""}`;
}

function studyView() {
  const d = S.data;
  const courses = d.courses || [];
  const exams = (d.plan.study?.exams || []).filter((e) => e.date && daysBetween(d.today, e.date) >= 0);
  const s = d.stats14;
  const labels = s.days.map((x) => DOW_SHORT[dowOf(x)][0].toUpperCase());
  return `<main class="screen">${topbarHtml("Studio", "Corsi, esami e lingue")}
    <div class="stack">
      ${modOn("studio") ? `<div class="section-head"><h2>Corsi</h2></div>
      ${courses.map(courseRow).join("") || `<div class="card empty"><h3>Carica e studia</h3><p class="small">Carica dispense, PDF o appunti: il coach li divide in unità con riassunti, quiz ed esame simulato. Oppure collega un corso che hai già.</p></div>`}
      <button class="btn block" data-act="openCourseForm">${ic("plus")}Aggiungi corso</button>
      ${exams.map((e) => `<div class="card row between"><div><p class="tiny muted">Esame</p><h3>${esc(e.name)}</h3><p class="small muted">${itDate(e.date)}</p></div><div class="num" style="font-size:34px;font-weight:700">${daysBetween(d.today, e.date)}<span class="faint" style="font-size:15px"> gg</span></div></div>`).join("")}` : ""}
      ${languageBlock()}
      <div class="card" style="margin-top:12px"><div class="row between"><h3>Minuti di studio</h3><span class="small muted">ultimi 14 giorni</span></div>${barChart(s.studyMin, { labels })}<p class="small muted">${sumOf(s.studyMin.slice(-7))} minuti negli ultimi 7 giorni</p></div>
    </div></main>`;
}

// ---------- Corpo ----------
function bodyView() {
  const d = S.data;
  const b = d.plan.body;
  if (!b)
    return `<main class="screen">${topbarHtml("Corpo", "Allenamento, peso e cibo")}<div class="card empty"><h3>Imposta il tuo obiettivo</h3><p class="small">Massa, fiato, tornare in forma. E se hai un infortunio, il coach prepara le schede solo con ciò che puoi fare, fase per fase.</p><button class="btn primary" style="margin-top:12px" data-act="openBodyForm">Inizia</button></div></main>`;
  const phaseWorkouts = (d.plan.workouts || []).filter((w) => w.phase === b.phase);
  const workouts = phaseWorkouts.length ? phaseWorkouts : (d.plan.workouts || []).filter((w) => !w.phase);
  const limitOver = b.phase === "limitata" && b.limitationUntil && b.limitationUntil <= d.today;
  const protToday = sumOf(d.logsToday.filter((l) => l.type === "proteine").map((l) => l.value));
  const weights = [...(d.statsMonth.weight || []), ...(d.stats14.weight || [])].filter((w, i, a) => a.findIndex((x) => x.date === w.date && x.value === w.value) === i).sort((x, y) => (x.date < y.date ? -1 : 1));
  const lastW = weights[weights.length - 1]?.value ?? b.weightStart;
  const s = d.stats14;
  const labels = s.days.map((x) => DOW_SHORT[dowOf(x)][0].toUpperCase());
  const meals = (s.meals || []).slice(-3);
  const phases = ["limitata", "recupero", "completa"];
  return `<main class="screen">${topbarHtml("Corpo", GOAL_LABEL[b.goal] || "Allenamento")}
    <div class="stack">
      ${limitOver ? `<div class="banner">${ic("spark")}<span><b>È passata la data della limitazione</b><br><span class="small muted">Se l'ortopedico ti ha dato l'ok, passa alla fase di recupero e rifaccio le schede.</span><br><button class="btn small primary" style="margin-top:8px" data-act="bodyPhase" data-phase="recupero">Passa al recupero</button></span></div>` : ""}
      <div class="card">
        <div class="row between"><div><p class="tiny muted">Fase attuale</p><h3>${PHASE_LABEL[b.phase]}</h3></div><button class="link small" data-act="openBodyForm">Modifica</button></div>
        <div class="phase-track">${phases.map((p) => `<button class="${p === b.phase ? "on" : phases.indexOf(p) < phases.indexOf(b.phase) ? "past" : ""}" data-act="bodyPhase" data-phase="${p}">${PHASE_LABEL[p]}</button>`).join("")}</div>
        ${b.limitation ? `<p class="small" style="margin-top:10px">${esc(b.limitation)}${b.limitationUntil ? ` · fino al ${shortDate(b.limitationUntil)}` : ""}</p>` : ""}
        ${b.phaseNote ? `<p class="small muted" style="margin-top:8px">${esc(b.phaseNote)}</p>` : ""}
      </div>
      <div class="section-head" style="margin-top:6px"><h2>Le schede</h2><button class="link small" data-act="bodyWorkouts">${S.busy?.workouts ? "Preparo…" : workouts.length ? "Rifai" : ""}</button></div>
      ${workouts.length
        ? workouts.map((w) => `<div class="card"><div class="row between"><b>${esc(w.name)}</b><span class="tiny muted">${w.exercises.length} esercizi</span></div>${w.focus ? `<p class="small muted">${esc(w.focus)}</p>` : ""}<p class="small" style="margin-top:8px">${w.exercises.map((e) => `${esc(e.name)} <span class="faint">${e.sets}×${esc(e.reps)}</span>`).join(" · ")}</p></div>`).join("")
        : `<div class="card"><p class="small muted">Nessuna scheda per questa fase.</p><button class="btn primary block" style="margin-top:10px" data-act="bodyWorkouts">${loadingBtn("workouts", "Prepara le schede", "Preparo le schede…")}</button></div>`}
      <p class="tiny muted">In palestra apri l'attività dalla giornata: trovi la scheda di oggi, a rotazione.</p>
      <div class="card"><div class="row between"><h3>Proteine di oggi</h3><span class="num" style="font-size:22px;font-weight:700">${Math.round(protToday)}<span class="faint" style="font-size:14px">${b.proteinTarget ? "/" + b.proteinTarget : ""} g</span></span></div>
        ${b.proteinTarget ? `<div class="bar ${protToday >= b.proteinTarget ? "ok" : "now"}" style="margin-top:8px"><i style="width:${Math.min(100, (protToday / b.proteinTarget) * 100)}%"></i></div>` : ""}
        <div class="row" style="margin-top:12px"><button class="btn small grow" data-act="addProtein" data-g="20">+20 g</button><button class="btn small grow" data-act="addProtein" data-g="30">+30 g</button><button class="btn small grow" data-act="quickLog" data-type="pasto">Pasto</button></div>
        <p class="tiny muted" style="margin-top:8px">20 g ≈ 3 uova, uno yogurt greco grande o 100 g di petto di pollo.</p>
        ${meals.length ? `<p class="small muted" style="margin-top:8px">Ultimi pasti: ${meals.map((x) => esc(x.note)).join(" · ")}</p>` : ""}</div>
      <div class="card"><div class="row between"><h3>Peso</h3><button class="btn small" data-act="quickLog" data-type="peso">Pesati</button></div>
        <div class="stat-row" style="margin-top:10px"><div class="stat" style="background:var(--s2)"><div class="v">${b.weightStart ?? "–"}<small>kg</small></div><div class="k">partenza</div></div><div class="stat" style="background:var(--s2)"><div class="v">${lastW ?? "–"}<small>kg</small></div><div class="k">ultimo</div></div><div class="stat" style="background:var(--s2)"><div class="v">${b.weightGoal ?? "–"}<small>kg</small></div><div class="k">obiettivo</div></div></div>
        ${weights.length > 1 ? barChart(weights.slice(-10).map((w) => w.value), { labels: weights.slice(-10).map((w) => w.date.slice(8)), height: 90, color: "var(--muted)" }) : `<p class="tiny muted" style="margin-top:10px">Pesati una volta a settimana, la mattina: qui vedi l'andamento.</p>`}</div>
      <div class="card"><div class="row between"><h3>Allenamenti</h3><span class="small muted">14 giorni</span></div>${barChart(s.workouts, { labels, height: 80 })}<p class="small muted">${sumOf(s.workouts.slice(-7))} negli ultimi 7 giorni · sonno medio ${s.sleepAvg ?? "–"} h</p></div>
    </div></main>`;
}

// ---------- Soldi ----------
function moneyView() {
  const d = S.data;
  const m = d.statsMonth;
  const b = d.plan.budget || {};
  const sg = b.savingsGoal;
  const cats = Object.entries(b.categories || {});
  const month = MONTHS[Number(d.today.slice(5, 7)) - 1];
  const dom = Number(d.today.slice(8, 10));
  const fixed = [...(b.fixed || [])].sort((x, y) => ((x.day - dom + 31) % 31) - ((y.day - dom + 31) % 31));
  let goal = "";
  if (sg) {
    const saved = Number(sg.saved) || 0;
    const left = Math.max(0, sg.target - saved);
    const months = sg.deadline ? Math.max(1, Math.ceil(daysBetween(d.today, sg.deadline) / 30)) : null;
    goal = `<div class="card"><p class="tiny muted">Obiettivo di risparmio</p><div class="row between"><h3>${esc(sg.title)}</h3><span class="num" style="font-size:22px;font-weight:700">${Math.round(saved)}<span class="faint" style="font-size:14px">/${sg.target} €</span></span></div>
      <div class="bar ok" style="margin-top:8px"><i style="width:${sg.target ? Math.min(100, (saved / sg.target) * 100) : 0}%"></i></div>
      <p class="small muted" style="margin-top:8px">${left ? `Mancano ${fmtEur(left)}${months ? `: circa ${fmtEur(Math.ceil(left / months))} al mese fino a ${shortDate(sg.deadline)}` : ""}.` : "Obiettivo raggiunto."}</p>
      <button class="btn small block" style="margin-top:10px" data-act="quickLog" data-type="risparmio">Metti da parte</button></div>`;
  }
  return `<main class="screen">${topbarHtml("Soldi", month[0].toUpperCase() + month.slice(1))}
    <div class="stack">
      <div class="stat-row"><div class="stat"><div class="v">${Math.round(m.income)}<small>€</small></div><div class="k">entrate</div></div><div class="stat"><div class="v">${Math.round(m.spentTotal)}<small>€</small></div><div class="k">spese</div></div><div class="stat"><div class="v">${Math.round(m.saved)}<small>€</small></div><div class="k">messi da parte</div></div></div>
      <div class="row"><button class="btn small grow" data-act="quickLog" data-type="entrata">+ Entrata</button><button class="btn small grow" data-act="quickLog" data-type="spesa">+ Spesa</button><button class="btn small grow" data-act="quickLog" data-type="risparmio">+ Risparmio</button></div>
      ${goal || `<div class="card"><h3>Obiettivo di risparmio</h3><p class="small muted" style="margin-top:6px">Un viaggio, un trasferimento, un acquisto: dagli una cifra e una data.</p><button class="btn small primary" style="margin-top:10px" data-act="editSection" data-section="budget">Imposta</button></div>`}
      <div class="card"><h3>Entrate del mese</h3>${Object.keys(m.incomeByCat || {}).length ? Object.entries(m.incomeByCat).map(([k, v]) => `<div class="row between small" style="margin-top:10px"><span>${esc(k)}</span><span>${fmtEur(v)}</span></div>`).join("") : `<p class="small muted" style="margin-top:6px">Nessuna entrata segnata questo mese.</p>`}</div>
      <div class="card"><div class="row between"><h3>Uscite fisse</h3><button class="link small" data-act="editSection" data-section="budget">Modifica</button></div>${fixed.length ? fixed.map((f) => `<div class="row between small" style="margin-top:10px"><span>${esc(f.title)}<span class="faint"> · il ${f.day}</span></span><span>${fmtEur(f.amount)}</span></div>`).join("") + `<div class="divider"></div><div class="row between small"><span class="muted">Totale al mese</span><b>${fmtEur(sumOf(fixed.map((f) => f.amount)))}</b></div>` : `<p class="small muted" style="margin-top:6px">Abbonamenti, telefono, palestra: aggiungili e ti avviso il giorno prima che escono.</p>`}</div>
      <div class="card"><div class="row between"><h3>Budget</h3><button class="link small" data-act="editSection" data-section="budget">Modifica</button></div>
        ${cats.length ? cats.map(([k, v]) => { const sp = m.spentByCat[k] || 0; const r = v ? sp / v : 0; return `<div style="margin-top:12px"><div class="row between small"><span>${esc(k)}</span><span class="${r > 1 ? "" : "muted"}" style="${r > 1 ? "color:var(--bad)" : ""}">${Math.round(sp)} / ${v} €</span></div><div class="bar ${r > 1 ? "bad" : r > 0.8 ? "now" : ""}" style="margin-top:5px"><i style="width:${Math.min(100, r * 100)}%"></i></div></div>`; }).join("") : `<p class="small muted" style="margin-top:6px">Dai un tetto alle categorie di spesa (cibo, uscite...) e vedi quanto ti resta.</p>`}</div>
    </div></main>`;
}

// ---------- Tu ----------
function meView() {
  const d = S.data;
  const p = d.profile;
  const g = d.game;
  const ws = d.weekScore;
  const lastRep = d.reports.find((r) => r.kind !== "monthly");
  const row = (act, title, sub, extra = "") => `<button class="list-btn" data-act="${act}" ${extra}><span><span>${title}</span>${sub ? `<br><span class="small muted">${sub}</span>` : ""}</span>${ic("chev")}</button>`;
  const verdict = (pct) => (pct >= 85 ? "Settimana seria. Continua così." : pct >= 65 ? "Discreta, ma puoi fare di più." : pct >= 40 ? "Troppe cose saltate. Va sistemata." : "Così non va. Si riparte da domani.");
  return `<main class="screen">${topbarHtml(esc(p.name || "Tu"), esc(p.email))}
    <div class="stack-l">
      <section class="card score-card">
        <p class="tiny muted">Voto della settimana${ws ? ` · ${ws.done}/${ws.planned} attività` : ""}</p>
        <div class="row between" style="align-items:flex-end"><div class="num score">${ws ? ws.pct + "<small>%</small>" : "–"}</div>${ring(g.progress, 56, g.level)}</div>
        <p style="margin-top:6px">${ws && ws.planned >= 3 ? verdict(ws.pct) : "Il voto si calcola man mano che passano le attività della settimana."}</p>
        <p class="small muted" style="margin-top:6px">${g.points} punti · serie ${g.streak} ${g.streak === 1 ? "giorno" : "giorni"} · record ${g.best}</p>
        ${lastRep ? `<button class="btn small block" style="margin-top:12px" data-act="openSheet" data-sheet="report" data-i="${d.reports.indexOf(lastRep)}">Report di domenica${lastRep.score !== undefined ? `: ${lastRep.score}%` : ""}</button>` : `<p class="tiny muted" style="margin-top:10px">Ogni domenica sera il coach ti dà il voto sincero della settimana.</p>`}
      </section>
      <section><div class="section-head"><h2>Coach</h2></div><div class="card" style="padding:2px 14px">
        ${row("openSheet", "Cosa sa di te", `${d.memory.length} ricordi`, 'data-sheet="memory"')}
        ${row("openSheet", "Impostazioni del coach", "tono, solleciti, voce", 'data-sheet="settings"')}
        ${row("enablePush", "Notifiche", d.pushDevices ? `attive su ${d.pushDevices} ${d.pushDevices === 1 ? "dispositivo" : "dispositivi"}` : "non attive")}
        ${d.pushDevices ? row("testPush", "Manda una notifica di prova", "") : ""}
        ${row("openSheet", "Il profilo che il coach ha di te", "", 'data-sheet="profileSummary"')}
      </div></section>
      <section><div class="section-head"><h2>La tua app</h2></div><div class="card" style="padding:2px 14px">
        ${row("openModules", "Moduli", "accendi solo quello che ti serve")}
        ${row("openSheet", "Routine settimanale", `${d.plan.routine.length} attività`, 'data-sheet="routine"')}
        ${row("tab", "Agenda della settimana", "", 'data-tab="agenda"')}
        ${row("editSection", "Esami e tesi", "", 'data-section="study"')}
        ${row("editSection", "Lingue", d.plan.languages.map((l) => l.name).join(", "), 'data-section="languages"')}
        ${row("editSection", "Date importanti", `${d.plan.importantDates.length} date`, 'data-section="importantDates"')}
        ${modOn("fumo") ? row("editSection", "Sigarette", d.plan.smoking?.active ? `limite di oggi: ${d.smoking.limit ?? "—"}` : "non attivo", 'data-section="smoking"') : ""}
        ${modOn("acqua") ? row("editSection", "Acqua", d.plan.water?.enabled ? `ogni ${d.plan.water.everyHours} ore` : "spento", 'data-section="water"') : ""}
      </div></section>
      ${d.reports.length ? `<section><div class="section-head"><h2>Report</h2></div><div class="card" style="padding:2px 14px">${d.reports.slice(0, 8).map((r, i) => `<button class="list-btn" data-act="openSheet" data-sheet="report" data-i="${i}"><span><b>${esc(r.title)}</b><br><span class="small muted">${r.kind === "monthly" ? "Mese" : "Settimana"} · ${itDate(r.to, false)}${r.score !== undefined ? ` · ${r.score}%` : ""}</span></span>${ic("chev")}</button>`).join("")}</div></section>` : ""}
      <section class="stack"><button class="btn block" data-act="regenPlan">Rifai il piano da capo</button><button class="btn ghost block" data-act="redoInterview">Rifai l'intervista iniziale</button><button class="btn danger block" data-act="logout">Esci</button></section>
    </div>
  </main>`;
}

// ---------- Fogli ----------
const quizRun = (pr) => pr.qs[pr.i];

Object.assign(SHEETS, {
  missionForm: {
    render() {
      const m = S.draft;
      const busy = S.busy?.mission;
      return `${head("Nuova missione", "Dai una scadenza: le tappe le calcola il coach all'indietro fino a oggi.")}
        <div class="stack">
          ${field("Cosa vuoi ottenere", bindInput("title", "text", 'placeholder="Es. Superare l\'esame di spagnolo"'))}
          <div><p class="small muted" style="margin-bottom:8px">Tipo</p><div class="chips">${Object.entries(KIND_LABEL).map(([k, l]) => `<button class="chip${m.kind === k ? " on" : ""}" data-act="draftSet" data-path="kind" data-v="${k}">${l}</button>`).join("")}</div></div>
          ${field("Scadenza", bindInput("deadline", "date"))}
          ${field("Dettagli utili per pianificare", `<textarea class="input" data-bind="details" placeholder="Es. 15 unità da studiare, esame a risposta multipla; oppure: capitoli 2 e 3 ancora da scrivere">${esc(m.details || "")}</textarea>`)}
          <button class="btn primary block" data-act="saveMission" ${busy ? "disabled" : ""}>${busy ? `<span class="spin-s"></span>Il coach divide la missione in tappe…` : "Crea la missione"}</button>
        </div>`;
    },
  },

  courseForm: {
    render() {
      const c = S.draft;
      const busy = S.busy?.course;
      const link = c.mode === "link";
      return `${head("Aggiungi corso")}
        <div class="seg" style="margin-bottom:14px"><button class="${!link ? "on" : ""}" data-act="draftSet" data-path="mode" data-v="upload">${ic("upload")}Carica materiale</button><button class="${link ? "on" : ""}" data-act="draftSet" data-path="mode" data-v="link">${ic("link")}Collega un link</button></div>
        <div class="stack">
          ${field("Nome del corso", bindInput("title", "text", `placeholder="${link ? "Es. Español en 30 días" : "Es. Spagnolo A2"}"`))}
          ${link
            ? `${field("Link", bindInput("url", "url", 'placeholder="https://..."'))}<p class="small muted">Per un corso che hai già (un sito, un'app web): lo trovi qui in Studio a un tocco.</p>
               <button class="btn primary block" data-act="saveCourseLink">Aggiungi</button>`
            : `${field("Obiettivo", bindInput("goal", "text", 'placeholder="Es. esame scritto a risposta multipla"'))}
               ${field("Data dell'esame (facoltativa)", bindInput("examDate", "date"))}
               <label class="file-drop"><input type="file" accept=".pdf,.txt,.md,text/plain,application/pdf" multiple data-file="course" hidden>${ic("upload")}<span>${c.files?.length ? `${c.files.length} file · ${Math.round((c.text || "").length / 1000)}k caratteri letti` : "Scegli PDF o file di testo"}</span></label>
               ${c.reading ? `<p class="small muted"><span class="spin-s"></span>Leggo i file…</p>` : ""}
               <p class="tiny muted">I file restano privati nel tuo account. Se hai una data d'esame il corso diventa anche una missione con le unità in calendario.</p>
               <button class="btn primary block" data-act="saveCourse" ${busy || c.reading ? "disabled" : ""}>${busy ? `<span class="spin-s"></span>Invio…` : "Crea il corso"}</button>`}
        </div>`;
    },
  },

  course: {
    tall: true,
    render({ id }) {
      const c = (S.data.courses || []).find((x) => x.id === id);
      if (!c) return head("Corso");
      let unlocked = true;
      const rows = c.units
        .map((u, i) => {
          const passed = (u.best ?? 0) >= 0.6;
          const open = unlocked;
          if (!passed) unlocked = false;
          return `<button class="list-btn unit${open ? "" : " locked"}" data-act="${open ? "openUnit" : "lockedUnit"}" data-id="${c.id}" data-u="${u.id}"><span><span class="tiny muted">Unità ${i + 1}${u.best !== null && u.best !== undefined ? ` · migliore ${Math.round(u.best * 100)}%` : ""}</span><br><span>${esc(u.title)}</span></span>${passed ? `<span class="pill ok">Superata</span>` : open ? ic("chev") : ic("lock")}</button>`;
        })
        .join("");
      const lastExam = (c.exams || []).slice(-1)[0];
      return `${head(esc(c.title), c.goal ? esc(c.goal) : `${c.units.length} unità`)}
        <p class="small muted">Si supera un'unità con almeno il 60% al quiz: solo allora si apre la successiva.</p>
        <div class="card" style="padding:2px 14px;margin-top:12px">${rows}</div>
        <div class="card" style="margin-top:12px"><h3>Simulazione d'esame</h3><p class="small muted" style="margin-top:4px">30 domande da tutte le unità, a tempo. ${lastExam ? `Ultima: ${lastExam.score}/${lastExam.total}.` : ""}</p><button class="btn primary block" style="margin-top:10px" data-act="startExam" data-id="${c.id}">Inizia la simulazione</button></div>
        <button class="btn danger block" style="margin-top:16px" data-act="courseDelete" data-id="${c.id}">Elimina il corso</button>`;
    },
  },

  unit: {
    tall: true,
    render({ id, u }) {
      const c = (S.data.courses || []).find((x) => x.id === id);
      const unit = c?.units.find((x) => x.id === u);
      if (!unit) return head("Unità");
      return `<div class="sheet-head"><button class="icon-btn" data-act="openCourse" data-id="${c.id}" aria-label="Indietro">${ic("back")}</button><span class="small muted">${esc(c.title)}</span><button class="icon-btn" data-act="closeSheet" aria-label="Chiudi">${ic("x")}</button></div>
        <h2>${esc(unit.title)}</h2>
        ${unit.rule ? `<div class="inset" style="margin-top:12px"><p class="tiny muted">La regola da ricordare</p><p style="margin-top:4px;font-weight:600">${esc(unit.rule)}</p>${unit.trick ? `<p class="small" style="margin-top:8px;color:var(--now)">Trucco: ${esc(unit.trick)}</p>` : ""}</div>` : ""}
        <ul class="key-points">${unit.summary.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        ${unit.wrong?.length ? `<div class="card" style="margin-top:12px"><p class="tiny muted">Hai sbagliato l'ultima volta</p>${unit.wrong.slice(0, 4).map((w) => `<p class="small" style="margin-top:6px">${esc(w)}</p>`).join("")}</div>` : ""}
        <button class="btn primary block" style="margin-top:16px" data-act="startUnitQuiz" data-id="${c.id}" data-u="${unit.id}" ${unit.questions?.length ? "" : "disabled"}>${unit.questions?.length ? `Fai il quiz (${Math.min(10, unit.questions.length)} domande)` : "Quiz non disponibile"}</button>
        <button class="btn ghost block" style="margin-top:8px" data-act="askUnit" data-id="${c.id}" data-u="${unit.id}">${ic("coach")}Spiegamela meglio</button>`;
    },
  },

  cquiz: {
    tall: true,
    render(pr) {
      const c = (S.data.courses || []).find((x) => x.id === pr.id);
      if (!c) return head("Quiz");
      const total = pr.qs.length;
      const title = pr.u ? c.units.find((x) => x.id === pr.u)?.title || "Quiz" : "Simulazione d'esame";
      if (pr.i >= total) {
        const score = pr.score || 0;
        const ok = score / total >= 0.6;
        return `${head(esc(title))}<div class="empty"><div class="num" style="font-size:64px;font-weight:700;color:${ok ? "var(--ok)" : "var(--bad)"}">${score}/${total}</div>
          <p>${ok ? (pr.u ? "Unità superata. Si apre la prossima." : "Simulazione superata. Così si arriva all'esame.") : pr.u ? "Sotto il 60%: l'unità resta da rifare. Rileggi la regola e riprova." : "Non basta ancora. Ripassa le unità dove sbagli di più."}</p></div>
          ${pr.wrong?.length ? `<div class="card"><p class="tiny muted">Da ripassare</p>${pr.wrong.slice(0, 6).map((w) => `<p class="small" style="margin-top:6px">${esc(w)}</p>`).join("")}</div>` : ""}
          <div class="stack" style="margin-top:14px">${!ok && pr.u ? `<button class="btn primary block" data-act="openUnit" data-id="${c.id}" data-u="${pr.u}">Rileggi l'unità</button>` : ""}<button class="btn block" data-act="openCourse" data-id="${c.id}">Torna al corso</button></div>`;
      }
      const q = quizRun(pr);
      const ans = pr.answer;
      return `${head(esc(title), `Domanda ${pr.i + 1} di ${total}${pr.u ? "" : " · " + (pr.score || 0) + " giuste"}`)}
        <p style="font-family:var(--display);font-size:21px;font-weight:600;line-height:1.25">${esc(q.q)}</p>
        ${q.options.map((o, k) => `<button class="quiz-opt${ans !== undefined ? (k === q.answer ? " right" : k === ans ? " wrong" : "") : ""}" data-act="cquizAnswer" data-k="${k}" ${ans !== undefined ? "disabled" : ""}>${esc(o)}</button>`).join("")}
        ${ans === undefined ? `<button class="link small" style="margin-top:12px" data-act="cquizAnswer" data-k="-1">Non lo so</button>` : `<p class="small muted" style="margin-top:12px">${esc(q.explain || "")}</p><button class="btn primary block" style="margin-top:14px" data-act="cquizNext">${pr.i + 1 === total ? "Vedi il risultato" : "Avanti"}</button>`}`;
    },
  },

  pathList: {
    tall: true,
    render() {
      const data = S.data.learn?.[S.learnLang] || {};
      const lessons = data.lessons || {};
      return `${head("Il percorso", "Tocca una lezione per aprirla")}<div class="card" style="padding:2px 14px">${(data.path?.lessons || [])
        .map((x) => `<button class="list-btn" data-act="openLesson" data-n="${x.n}"><span><span class="tiny muted">Lezione ${x.n}</span><br><span>${esc(x.title)}</span></span>${lessons[x.n]?.done ? `<span class="pill ok">Fatta</span>` : ic("chev")}</button>`)
        .join("")}</div><button class="link small" style="margin-top:12px" data-act="loadPath" data-refresh="1">Rifai il percorso da capo</button>`;
    },
  },

  lesson: {
    full: true,
    render({ n }) {
      const code = S.learnLang;
      const data = S.data.learn?.[code] || {};
      const meta = data.path?.lessons.find((x) => x.n === Number(n));
      const l = data.lessons?.[n]?.content;
      const pr = S.sheet.props;
      const top = `<div class="sheet-head"><button class="icon-btn" data-act="closeSheet" aria-label="Chiudi">${ic("back")}</button><span class="small muted">Lezione ${n}</span><span style="width:40px"></span></div><h1>${esc(meta?.title || "")}</h1>`;
      if (!l) return `${top}<div style="padding:40px 0"><div class="spin"></div><p class="muted small" style="text-align:center;margin-top:12px">Preparo la lezione…</p></div>`;
      const lc = langCode(code);
      const sayBtn = (t) => `<button class="icon-btn" data-act="say" data-text="${attr(t)}" data-lang="${lc}" aria-label="Ascolta">${ic("speaker")}</button>`;
      let quiz = "";
      if (pr.quiz) {
        const qs = l.quiz || [];
        if (pr.qi >= qs.length) {
          const ok = (pr.score || 0) / qs.length >= 0.6;
          quiz = `<div class="card" style="margin-top:16px;text-align:center"><div class="num" style="font-size:48px;font-weight:700;color:${ok ? "var(--ok)" : "var(--bad)"}">${pr.score || 0}/${qs.length}</div><p>${ok ? "Lezione fatta." : "Rileggi le frasi e riprova."}</p><button class="btn ${ok ? "primary" : ""} block" style="margin-top:12px" data-act="${ok ? "closeSheet" : "lessonQuiz"}">${ok ? "Chiudi" : "Riprova il quiz"}</button></div>`;
        } else {
          const q = qs[pr.qi];
          const ans = pr.answer;
          quiz = `<div class="card" style="margin-top:16px"><p class="tiny muted">Quiz · ${pr.qi + 1} di ${qs.length}</p><p style="font-weight:600;margin-top:6px">${esc(q.q)}</p>${q.options.map((o, k) => `<button class="quiz-opt${ans !== undefined ? (k === Number(q.answer) ? " right" : k === ans ? " wrong" : "") : ""}" data-act="lessonAnswer" data-k="${k}" ${ans !== undefined ? "disabled" : ""}>${esc(o)}</button>`).join("")}${ans !== undefined ? `<p class="small muted" style="margin-top:10px">${esc(q.explain || "")}</p><button class="btn primary block" style="margin-top:12px" data-act="lessonNext">Avanti</button>` : ""}</div>`;
        }
      }
      return `${top}${l.intro ? `<p class="muted" style="margin-top:8px">${esc(l.intro)}</p>` : ""}
        <div class="section"><div class="section-head"><h2>Parole</h2></div><div class="card" style="padding:2px 14px">${(l.vocab || []).map((v) => `<div class="list-btn" style="cursor:default"><span><b>${esc(v.word)}</b>${v.pron ? ` <span class="faint small">${esc(v.pron)}</span>` : ""}<br><span class="small muted">${esc(v.it)}</span></span>${sayBtn(v.word)}</div>`).join("")}</div></div>
        <div class="section"><div class="section-head"><h2>Frasi pronte</h2></div><div class="card" style="padding:2px 14px">${(l.phrases || []).map((v) => `<div class="list-btn" style="cursor:default"><span>${esc(v.text)}<br><span class="small muted">${esc(v.it)}</span></span>${sayBtn(v.text)}</div>`).join("")}</div></div>
        <div class="section"><div class="section-head"><h2>Dialogo</h2><button class="link small" data-act="say" data-text="${attr((l.dialogue || []).map((x) => x.text).join(" "))}" data-lang="${lc}">Ascolta tutto</button></div><div class="stack-s">${(l.dialogue || []).map((x) => `<div class="inset"><p class="tiny muted">${esc(x.who)}</p><p>${esc(x.text)}</p><p class="small muted">${esc(x.it)}</p></div>`).join("")}</div></div>
        ${l.tip ? `<div class="section card"><p class="tiny muted">Regola</p><p style="margin-top:4px">${esc(l.tip)}</p></div>` : ""}
        <div style="padding-bottom:40px">${quiz || `<button class="btn primary block" style="margin-top:18px" data-act="lessonQuiz">Fai il quiz</button>`}</div>`;
    },
  },

  roleplay: {
    full: true,
    render({ id }) {
      const code = S.learnLang;
      const data = S.data.learn?.[code] || {};
      const sc = data.path?.scenarios.find((x) => x.id === id);
      const rp = data.roleplay?.scenarioId === id ? data.roleplay : null;
      const lc = langCode(code);
      const pr = S.sheet.props;
      const turns = rp?.turns || [];
      const bubbles = turns
        .map((t, i) =>
          t.who === "me"
            ? `<div class="msg user">${esc(t.text)}${t.correction ? `<span class="rp-fix">${esc(t.correction)}</span>` : ""}</div>`
            : `<div class="msg coach"><div class="row between" style="flex-wrap:nowrap;gap:8px"><span>${esc(t.text)}</span><button class="icon-btn" style="flex:none" data-act="say" data-text="${attr(t.text)}" data-lang="${lc}" aria-label="Ascolta">${ic("speaker")}</button></div>${pr.showIt?.[i] ? `<p class="small muted" style="margin-top:4px">${esc(t.it)}</p>` : `<button class="link tiny" data-act="rpShowIt" data-i="${i}">Traduci</button>`}</div>`
        )
        .join("");
      const last = turns[turns.length - 1];
      return `<div class="sheet-head"><button class="icon-btn" data-act="closeSheet" aria-label="Chiudi">${ic("back")}</button><div style="text-align:center"><b>${esc(sc?.title || "")}</b><p class="tiny muted">il coach è: ${esc(sc?.role || "")}</p></div><button class="link small" data-act="rpRestart" data-id="${id}">Da capo</button></div>
        <div class="thread rp-thread">${bubbles}${pr.busy ? '<div class="msg coach typing"><span>●</span><span>●</span><span>●</span></div>' : ""}</div>
        ${rp?.done ? `<div class="card" style="margin-top:12px;text-align:center"><p><b>Scena completata.</b> +10 punti.</p><button class="btn small" style="margin-top:8px" data-act="rpRestart" data-id="${id}">Rifalla</button></div>` : ""}
        ${last?.hint && !rp?.done ? `<div style="margin-top:10px">${pr.hint ? `<p class="small muted">Puoi dire: <i>${esc(last.hint)}</i></p>` : `<button class="link small" data-act="rpHint">Non so cosa dire</button>`}</div>` : ""}
        <div style="height:110px"></div>
        <div class="dock no-tabs"><div class="dock-inner"><div class="composer"><textarea rows="1" id="rp-input" placeholder="Rispondi in ${esc((S.data.plan.languages.find((l) => l.code === code) || {}).name || "")}…" enterkeyhint="send"></textarea><button class="send" data-act="rpSend" aria-label="Invia">${ic("send")}</button></div><button class="rp-mic${pr.rec ? " rec" : ""}" data-act="rpMic" aria-label="Parla">${ic(pr.rec ? "stop" : "mic")}</button></div></div>`;
    },
    after() {
      requestAnimationFrame(() => {
        const sh = $(".sheet");
        if (sh) sh.scrollTop = sh.scrollHeight;
      });
    },
  },

  bodyForm: {
    tall: true,
    render() {
      const b = S.draft;
      const busy = S.busy?.body;
      return `${head("Il tuo corpo", "Il coach prepara le schede in base a obiettivo e fase.")}
        <div class="stack">
          <div><p class="small muted" style="margin-bottom:8px">Obiettivo</p><div class="chips">${Object.entries(GOAL_LABEL).map(([k, l]) => `<button class="chip${b.goal === k ? " on" : ""}" data-act="draftSet" data-path="goal" data-v="${k}">${l}</button>`).join("")}</div></div>
          ${field("Su cosa insistere", bindInput("focus", "text", 'placeholder="Es. gambe e fiato"'))}
          <div class="form-grid">${field("Altezza (cm)", bindInput("height", "number"))}${field("Peso oggi (kg)", bindInput("weightStart", "number"))}${field("Peso obiettivo", bindInput("weightGoal", "number"))}${field("Allenamenti/sett.", bindInput("daysPerWeek", "number"))}</div>
          ${field("Esperienza", bindInput("background", "text", 'placeholder="Es. 20 anni di judo agonistico, fermo da 2 anni"'))}
          <div><p class="small muted" style="margin-bottom:8px">Fase</p><div class="chips">${["limitata", "recupero", "completa"].map((p) => `<button class="chip${b.phase === p ? " on" : ""}" data-act="draftSet" data-path="phase" data-v="${p}">${PHASE_LABEL[p]}</button>`).join("")}</div></div>
          ${b.phase !== "completa" ? `${field("Infortunio o limitazione", bindInput("limitation", "text", 'placeholder="Es. gesso alla gamba destra"'))}${field("Fino a quando (circa)", bindInput("limitationUntil", "date"))}<p class="tiny muted">In fase limitata il coach non mette mai esercizi sulla parte infortunata. Chiedi comunque all'ortopedico cosa puoi fare.</p>` : ""}
          <button class="btn primary block" data-act="saveBody" ${busy ? "disabled" : ""}>${busy ? `<span class="spin-s"></span>Preparo le schede…` : "Salva e prepara le schede"}</button>
        </div>`;
    },
  },

  modules: {
    render() {
      const mods = S.draft;
      const list = [
        ["missioni", "Missioni", "Obiettivi con scadenza divisi in tappe"],
        ["studio", "Studio", "Carica e studia, corsi ed esami"],
        ["lingue", "Lingue", "Lezioni e conversazioni a voce"],
        ["corpo", "Corpo", "Allenamento a fasi, peso e cibo"],
        ["soldi", "Soldi", "Entrate, spese, fisse e risparmi"],
        ["fumo", "Fumo", "Piano per ridurre le sigarette"],
        ["acqua", "Acqua", "Promemoria per bere"],
      ];
      return `${head("Moduli", "Accendi solo quello che ti serve: il resto sparisce dall'app.")}
        <div class="card" style="padding:2px 14px">${list.map(([k, l, dsc]) => `<button class="list-btn" data-act="toggleModule" data-k="${k}"><span><span>${l}</span><br><span class="small muted">${dsc}</span></span><span class="switch${mods[k] !== false ? " on" : ""}"><i></i></span></button>`).join("")}</div>
        <button class="btn primary block" style="margin-top:14px" data-act="saveModules">Salva</button>`;
    },
  },
});
