/* Coach Life — sezioni Missioni, Studio, Corpo, Soldi e Tu, con i loro fogli. */
"use strict";

const KIND_LABEL = { esame: "Esame", tesi: "Tesi", lingua: "Lingua", corpo: "Corpo", lavoro: "Lavoro", soldi: "Soldi", altro: "Altro" };
const PHASE_LABEL = { limitata: "Ho un infortunio", recupero: "Sto recuperando", completa: "Sto bene" };
const GOAL_LABEL = { massa: "Mettere massa", dimagrire: "Dimagrire", forma: "Tornare in forma", fiato: "Fiato e resistenza", salute: "Salute" };
const INCOME_CATS = ["lavoro", "clienti", "progetti", "regali", "altro"];
const shortDate = (date) => (date ? itDate(date, false) : "");
const sumOf = (a) => a.reduce((x, y) => x + (Number(y) || 0), 0);
const loadingBtn = (key, label, busyLabel) => (S.busy?.[key] ? `<span class="spin-s"></span>${busyLabel}` : label);

// ---------- Riquadri ----------
const KIND_ICON = { esame: "book", tesi: "edit", lingua: "lang", corpo: "dumbbell", lavoro: "agenda", soldi: "wallet", altro: "flag" };
function tile({ act, attrs = "", icon, title, val = "", sub = "", bar = null, color = "" }) {
  return `<button class="tile" data-act="${act}" ${attrs} ${color ? `style="--tile:${color}"` : ""}>
    <span class="t-ic">${ic(icon)}</span><b>${title}</b>
    ${val !== "" ? `<span class="t-val">${val}</span>` : ""}
    ${bar !== null ? `<span class="t-bar"><i style="width:${Math.max(0, Math.min(100, bar))}%"></i></span>` : ""}
    ${sub ? `<span class="t-sub">${sub}</span>` : ""}
  </button>`;
}
const addTile = (act, label, attrs = "") => `<button class="tile add" data-act="${act}" ${attrs}>${ic("plus")}<span class="small">${label}</span></button>`;

// ---------- Missioni ----------
function missionCard(m) {
  const d = S.data;
  const st = missionStatus(m, d.today);
  const next = st.next;
  return `<div class="card led mission">
    <div class="row between" style="align-items:flex-start;flex-wrap:nowrap">
      <div><p class="tiny muted">${KIND_LABEL[m.kind] || "Missione"}${m.deadline ? ` · scadenza ${shortDate(m.deadline)}` : ""}</p></div>
      ${st.daysLeft !== null && st.state !== "fatta" ? `<div class="num" style="font-size:28px;font-weight:700;line-height:1;text-align:right">${Math.max(0, st.daysLeft)}<span class="faint" style="font-size:13px"> gg</span></div>` : ""}
    </div>
    <div class="row between" style="margin-top:6px">${missionLabel(st)}<span class="small muted">${st.done}/${st.total} tappe</span></div>
    <div class="bar ${st.state === "indietro" ? "bad" : "ok"}" style="margin-top:8px"><i style="width:${st.pct}%"></i></div>
    ${m.why ? `<p class="small muted" style="margin-top:10px">${esc(m.why)}</p>` : ""}
    ${next ? `<div class="inset next-step" style="margin-top:12px"><div><p class="tiny muted">Prossima tappa${next.due ? " · entro " + shortDate(next.due) : ""}</p><p style="margin-top:2px">${esc(next.title)}</p></div><button class="btn small primary" data-act="missionStep" data-m="${m.id}" data-s="${next.id}" data-done="1">Fatta</button></div>` : ""}
    ${m.building ? `<p class="small muted" style="margin-top:10px"><span class="spin-s"></span>Ricalcolo le tappe…</p>` : st.state === "indietro" ? `<button class="btn small block" style="margin-top:10px" data-act="missionReplan" data-m="${m.id}">Ricalcola le tappe da oggi</button>` : ""}
  </div>
  <div class="section-head" style="margin-top:16px"><h3>Tutte le tappe</h3></div>
  <div class="card" style="padding:2px 14px">${m.steps
    .map((x) => `<button class="list-btn" data-act="missionStep" data-m="${m.id}" data-s="${x.id}" style="padding:9px 2px"><span><span class="${x.done ? "faint" : ""}" style="${x.done ? "text-decoration:line-through" : ""}">${esc(x.title)}</span>${x.due ? `<br><span class="tiny" style="color:${!x.done && x.due < d.today ? "var(--bad)" : "var(--muted)"}">${shortDate(x.due)}</span>` : ""}</span><span class="check ${x.done ? "done" : ""}" style="width:26px;height:26px;flex:none">${ic("check")}</span></button>`)
    .join("")}</div>
  <div class="row" style="margin-top:14px"><button class="btn small ghost grow" data-act="askMission" data-m="${m.id}">${ic("coach")}Chiedi al coach</button><button class="btn small ghost grow" data-act="missionDelete" data-m="${m.id}">${ic("trash")}Elimina</button></div>`;
}

function thesisCard(th) {
  const paras = th.chapters.flatMap((c) => c.paragraphs);
  const doneP = paras.filter((x) => x.done).length;
  return `<div class="card"><p class="small muted">${doneP}/${paras.length} paragrafi</p>
    <div class="bar ok" style="margin-top:8px"><i style="width:${paras.length ? (doneP / paras.length) * 100 : 0}%"></i></div>
    ${th.chapters.map((c, ci) => `<div style="margin-top:12px"><b>${esc(c.title)}</b>${c.paragraphs.map((x, pi) => `<button class="list-btn" data-act="toggleThesis" data-c="${ci}" data-p="${pi}" style="padding:9px 2px"><span class="${x.done ? "faint" : ""}" style="${x.done ? "text-decoration:line-through" : ""}">${esc(x.title)}</span><span class="check ${x.done ? "done" : ""}" style="width:24px;height:24px">${ic("check")}</span></button>`).join("")}</div>`).join("")}
    <button class="btn small ghost" style="margin-top:10px" data-act="editSection" data-section="study">Modifica capitoli</button></div>`;
}

function missionsView() {
  const d = S.data;
  const ms = d.plan.missions || [];
  const active = ms.filter((m) => !m.done);
  const done = ms.filter((m) => m.done);
  const th = d.plan.study?.thesis;
  const tiles = active.map((m) => {
    if (m.building) return tile({ act: "noop", icon: KIND_ICON[m.kind] || "flag", title: esc(m.title), sub: `<span class="spin-s"></span>calcolo le tappe…` });
    if (m.error && !m.steps.length) return tile({ act: "openMission", attrs: `data-m="${m.id}"`, icon: KIND_ICON[m.kind] || "flag", title: esc(m.title), sub: `<span style="color:var(--bad)">${esc(m.error)}</span>` });
    const st = missionStatus(m, d.today);
    const sub = st.state === "indietro" ? `<span style="color:var(--bad)">Indietro di ${st.daysLate} gg</span>` : st.state === "avanti" ? `<span style="color:var(--ok)">Avanti</span>` : `<span style="color:var(--ok)">In linea</span>`;
    return tile({ act: "openMission", attrs: `data-m="${m.id}"`, icon: KIND_ICON[m.kind] || "flag", title: esc(m.title), val: st.daysLeft !== null ? `${Math.max(0, st.daysLeft)}<small> gg</small>` : `${st.pct}<small>%</small>`, bar: st.pct, sub });
  });
  if (th) {
    const paras = th.chapters.flatMap((c) => c.paragraphs);
    const n = paras.filter((x) => x.done).length;
    tiles.push(tile({ act: "openSheet", attrs: 'data-sheet="thesis"', icon: "edit", title: "Capitoli della tesi", val: `${n}<small>/${paras.length}</small>`, bar: paras.length ? (n / paras.length) * 100 : 0, sub: "paragrafi scritti" }));
  }
  if ((d.plan.goals || []).length) tiles.push(tile({ act: "openSheet", attrs: 'data-sheet="goals"', icon: "spark", title: "Obiettivi", val: d.plan.goals.length, sub: "a lungo termine" }));
  if (done.length) tiles.push(tile({ act: "openSheet", attrs: 'data-sheet="doneMissions"', icon: "check", title: "Compiute", val: done.length, color: "var(--ok)" }));
  tiles.push(addTile("openMissionForm", "Nuova missione"));
  return `<main class="screen">${topbarHtml("Missioni", "Obiettivi con scadenza")}
    ${active.length ? "" : `<p class="small muted" style="margin-bottom:12px">Un esame, la tesi, un trasferimento, la forma fisica: dai una scadenza e il coach la divide in tappe fino a oggi.</p>`}
    <div class="tiles">${tiles.join("")}</div></main>`;
}

// ---------- Studio ----------
function languageBlock(code) {
  const d = S.data;
  const langs = d.plan.languages || [];
  const L = langs.find((l) => l.code === code) || langs[0];
  if (!L) return "";
  const data = d.learn?.[L.code] || {};
  const path = data.path;
  const lessons = data.lessons || {};
  const nextLesson = path?.lessons.find((x) => !lessons[x.n]?.done);
  const doneLessons = path ? path.lessons.filter((x) => lessons[x.n]?.done).length : 0;
  const deck = data.deck || [];
  const due = deck.filter((c) => !c.due || c.due <= d.today);
  const w = data.word?.date === d.today ? data.word : null;
  return `<p class="small muted" style="margin-bottom:12px">Livello ${esc(L.level)}${L.goal ? " · " + esc(L.goal) : ""}</p>
    ${path
      ? `<div class="now-card"><div class="label">Percorso · ${doneLessons}/${path.lessons.length} lezioni</div>
          ${nextLesson ? `<div class="now-title" style="margin-top:8px">Lezione ${nextLesson.n}: ${esc(nextLesson.title)}</div>${nextLesson.situation ? `<p class="small muted" style="margin-top:4px">${esc(nextLesson.situation)}</p>` : ""}<div class="now-actions"><button class="btn primary" data-act="openLesson" data-n="${nextLesson.n}">${ic("play")}Inizia</button><button class="btn" data-act="openSheet" data-sheet="pathList">Tutte</button></div>` : `<div class="now-title" style="margin-top:8px">Percorso completato</div>`}
        </div>
        <div class="section-head" style="margin-top:16px"><h3>Conversazioni a voce</h3></div>
        <div class="tiles">${path.scenarios.map((sc) => tile({ act: "openRoleplay", attrs: `data-id="${sc.id}"`, icon: "coach", title: esc(sc.title), sub: "con: " + esc(sc.role) })).join("")}</div>`
      : `<div class="card led"><h3>Il tuo percorso</h3><p class="small muted" style="margin-top:6px">30 lezioni brevi dal tuo livello${L.goal ? " fino all'obiettivo: " + esc(L.goal) : ""}, più conversazioni a voce nelle situazioni vere.</p><button class="btn primary block" style="margin-top:12px" data-act="loadPath">${loadingBtn("path", "Crea il mio percorso", "Preparo il percorso…")}</button></div>`}
    <div class="section-head" style="margin-top:16px"><h3>Ripasso</h3></div>
    <div class="tiles">
      ${tile({ act: "openSheet", attrs: 'data-sheet="cards"', icon: "spark", title: "Flashcard", val: due.length, sub: "da ripassare" })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="quiz"', icon: "check", title: "Quiz della settimana", val: data.quiz?.result ? `${data.quiz.result.score}<small>/${data.quiz.result.total}</small>` : "–" })}
    </div>
    ${w ? `<div class="card" style="margin-top:12px"><div class="row between"><div><p class="tiny muted">Parola del giorno</p><p style="font-family:var(--display);font-size:24px;font-weight:600">${esc(w.word)}</p></div><button class="icon-btn" data-act="say" data-text="${attr(w.word + ". " + w.example)}" data-lang="${langCode(L.code)}" aria-label="Ascolta">${ic("speaker")}</button></div><p class="small">${esc(w.translation)}${w.pronunciation ? ` <span class="faint">· ${esc(w.pronunciation)}</span>` : ""}</p><p class="small muted" style="margin-top:6px">${esc(w.example)}</p></div>` : ""}`;
}

function courseTile(c) {
  if (c.kind === "link") return tile({ act: "openLink", attrs: `data-url="${attr(c.url)}" data-id="${c.id}"`, icon: "link", title: esc(c.title), sub: "corso collegato · tocca per aprire" });
  if (c.status === "building" || c.status === "questions") return tile({ act: "noop", icon: "book", title: esc(c.title || "Nuovo corso"), sub: `<span class="spin-s"></span>${c.status === "questions" ? `quiz ${c.progressBuild || 0}/${c.units.length}` : "lo sto preparando…"}` });
  if (c.status === "error") return tile({ act: "courseRetry", attrs: `data-id="${c.id}"`, icon: "book", title: esc(c.title || "Corso"), sub: `<span style="color:var(--bad)">Errore · tocca per riprovare</span>` });
  const passed = c.units.filter((u) => (u.best ?? 0) >= 0.6).length;
  const left = c.examDate ? daysBetween(S.data.today, c.examDate) : null;
  return tile({ act: "openCourse", attrs: `data-id="${c.id}"`, icon: "book", title: esc(c.title), val: `${passed}<small>/${c.units.length}</small>`, bar: c.units.length ? (passed / c.units.length) * 100 : 0, sub: left !== null && left >= 0 ? `esame tra ${left} gg` : "unità superate" });
}

function studyView() {
  const d = S.data;
  const courses = modOn("studio") ? d.courses || [] : [];
  const langs = modOn("lingue") ? d.plan.languages || [] : [];
  const exams = (d.plan.study?.exams || []).filter((e) => e.date && daysBetween(d.today, e.date) >= 0);
  const s = d.stats14;
  const labels = s.days.map((x) => DOW_SHORT[dowOf(x)][0].toUpperCase());
  // Spagnolo: se c'è il tuo corso "Español en 30 días", resta solo quella casella (lingua ed esame finiscono lì dentro)
  const priv = modOn("studio") ? d.privateCourses || [] : [];
  const isEs = (txt) => /spagn|españ|espan|spanish/i.test(String(txt || ""));
  const hasEs = priv.some((c) => c.id === "spagnolo");
  const esExam = hasEs ? exams.find((e) => isEs(e.name)) : null;
  const tiles = [
    ...langs.filter((l) => !(hasEs && (l.code === "es" || isEs(l.name)))).map((l) => {
      const data = d.learn?.[l.code] || {};
      const n = data.path ? data.path.lessons.filter((x) => data.lessons?.[x.n]?.done).length : 0;
      return tile({ act: "openLanguage", attrs: `data-code="${l.code}"`, icon: "lang", title: esc(l.name), val: data.path ? `${n}<small>/${data.path.lessons.length}</small>` : esc(l.level), bar: data.path ? (n / data.path.lessons.length) * 100 : null, sub: data.path ? "lezioni fatte" : "livello" });
    }),
    ...priv.map((c) =>
      c.id === "spagnolo" && esExam
        ? tile({ act: "openPrivate", attrs: `data-id="${c.id}"`, icon: "book", title: esc(c.title), val: `${daysBetween(d.today, esExam.date)}<small> gg</small>`, sub: `all'esame · ${itDate(esExam.date, false)}` })
        : tile({ act: "openPrivate", attrs: `data-id="${c.id}"`, icon: "book", title: esc(c.title), sub: esc(c.sub || "corso personale") })
    ),
    ...courses.filter((c) => !(hasEs && isEs(c.title))).map(courseTile),
    ...exams.filter((e) => !(hasEs && isEs(e.name))).map((e) => tile({ act: "editSection", attrs: 'data-section="study"', icon: "agenda", title: esc(e.name), val: `${daysBetween(d.today, e.date)}<small> gg</small>`, sub: itDate(e.date, false) })),
  ];
  const th = d.plan.study?.thesis;
  if (th && modOn("studio")) {
    const paras = (th.chapters || []).flatMap((c) => (c.paragraphs?.length ? c.paragraphs : [c]));
    const n = paras.filter((x) => x.done).length;
    const days = th.deadline ? daysBetween(d.today, th.deadline) : null;
    tiles.unshift(tile({ act: "openSheet", attrs: 'data-sheet="thesis"', icon: "edit", title: esc(th.title ? "Tesi" : "Tesi di laurea"), val: paras.length ? `${n}<small>/${paras.length}</small>` : days !== null ? `${days}<small> gg</small>` : "", bar: paras.length ? (n / paras.length) * 100 : null, sub: paras.length ? `paragrafi scritti${days !== null ? ` · consegna tra ${days} gg` : ""}` : th.deadline ? `consegna ${itDate(th.deadline, false)}` : esc(th.title || "") }));
  }
  if (modOn("studio")) tiles.push(addTile("openCourseForm", "Aggiungi corso"));
  if (modOn("lingue") && !langs.length) tiles.push(addTile("editSection", "Aggiungi lingua", 'data-section="languages"'));
  return `<main class="screen">${topbarHtml("Studio", "Corsi, esami e lingue")}
    <div class="tiles">${tiles.join("")}</div>
    <div class="card" style="margin-top:16px"><div class="row between"><h3>Minuti di studio</h3><span class="small muted">14 giorni</span></div>${barChart(s.studyMin, { labels, color: "var(--acc)" })}<p class="small muted">${sumOf(s.studyMin.slice(-7))} minuti negli ultimi 7 giorni</p></div>
  </main>`;
}

// ---------- Corpo ----------
function bodyView() {
  const d = S.data;
  const b = d.plan.body;
  if (!b)
    return `<main class="screen">${topbarHtml("Corpo", "Allenamento, peso e cibo")}<div class="card led empty"><h3>Imposta il tuo obiettivo</h3><p class="small">Massa, fiato, tornare in forma. E se hai un infortunio, il coach prepara le schede solo con ciò che puoi fare.</p><button class="btn primary" style="margin-top:12px" data-act="openBodyForm">Inizia</button></div></main>`;
  const workouts = bodyWorkoutsList();
  const limitOver = b.phase === "limitata" && b.limitationUntil && b.limitationUntil <= d.today;
  const protToday = sumOf(d.logsToday.filter((l) => l.type === "proteine").map((l) => l.value));
  const weights = bodyWeights();
  const lastW = weights[weights.length - 1]?.value ?? b.weightStart;
  const s = d.stats14;
  return `<main class="screen">${topbarHtml("Corpo", GOAL_LABEL[b.goal] || "Allenamento")}
    ${limitOver ? `<div class="banner" style="margin-bottom:12px">${ic("spark")}<span><b>È passata la data dell'infortunio</b><br><span class="small muted">Se l'ortopedico ti ha dato l'ok, passa a "Sto recuperando".</span><br><button class="btn small primary" style="margin-top:8px" data-act="bodyPhase" data-phase="recupero">Sto recuperando</button></span></div>` : ""}
    <div class="tiles">
      ${tile({ act: "openSheet", attrs: 'data-sheet="bodyPhase"', icon: "spark", title: "Come stai", val: "", sub: `<b style="font-size:15px;color:var(--text)">${PHASE_LABEL[b.phase]}</b>${b.limitation ? "<br>" + esc(b.limitation) : ""}` })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="bodyWorkouts"', icon: "dumbbell", title: "Le schede", val: b.building ? "" : workouts.length || "–", sub: b.building ? `<span class="spin-s"></span>le sto preparando…` : workouts.length ? "a rotazione" : "da preparare" })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="bodyProtein"', icon: "flame", title: "Proteine oggi", val: `${Math.round(protToday)}<small>${b.proteinTarget ? "/" + b.proteinTarget : ""} g</small>`, bar: b.proteinTarget ? (protToday / b.proteinTarget) * 100 : null })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="bodyWeight"', icon: "chart", title: "Peso", val: `${lastW ?? "–"}<small> kg</small>`, sub: b.weightGoal ? `obiettivo ${b.weightGoal} kg` : "" })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="bodyStats"', icon: "today", title: "Allenamenti", val: sumOf(s.workouts.slice(-7)), sub: "negli ultimi 7 giorni" })}
      ${tile({ act: "openBodyForm", icon: "edit", title: "Obiettivo", sub: GOAL_LABEL[b.goal] + (b.focus ? " · " + esc(b.focus) : "") })}
    </div></main>`;
}
function bodyWorkoutsList() {
  const d = S.data;
  const b = d.plan.body;
  const phaseW = (d.plan.workouts || []).filter((w) => w.phase === b?.phase);
  return phaseW.length ? phaseW : (d.plan.workouts || []).filter((w) => !w.phase);
}
function bodyWeights() {
  const d = S.data;
  return [...(d.statsMonth.weight || []), ...(d.stats14.weight || [])].filter((w, i, a) => a.findIndex((x) => x.date === w.date && x.value === w.value) === i).sort((x, y) => (x.date < y.date ? -1 : 1));
}

// ---------- Soldi ----------
function moneyView() {
  const d = S.data;
  const m = d.statsMonth;
  const b = d.plan.budget || {};
  const sg = b.savingsGoal;
  const fixedTot = sumOf((b.fixed || []).map((f) => f.amount));
  const cats = Object.values(b.categories || {});
  const budgetTot = sumOf(cats);
  const month = MONTHS[Number(d.today.slice(5, 7)) - 1];
  return `<main class="screen">${topbarHtml("Soldi", month[0].toUpperCase() + month.slice(1))}
    <div class="tiles">
      ${tile({ act: "openSheet", attrs: 'data-sheet="moneyIncome"', icon: "plus", title: "Entrate", val: `${Math.round(m.income)}<small> €</small>`, sub: "questo mese" })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="moneySpent"', icon: "wallet", title: "Spese", val: `${Math.round(m.spentTotal)}<small> €</small>`, sub: budgetTot ? `budget ${budgetTot} €` : "questo mese", bar: budgetTot ? (m.spentTotal / budgetTot) * 100 : null })}
      ${sg ? tile({ act: "openSheet", attrs: 'data-sheet="moneySavings"', icon: "flag", title: esc(sg.title), val: `${Math.round(sg.saved || 0)}<small>/${sg.target} €</small>`, bar: sg.target ? ((sg.saved || 0) / sg.target) * 100 : 0, sub: "risparmio" }) : tile({ act: "editSection", attrs: 'data-section="budget"', icon: "flag", title: "Obiettivo di risparmio", sub: "imposta cifra e data" })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="moneyFixed"', icon: "agenda", title: "Uscite fisse", val: `${Math.round(fixedTot)}<small> €</small>`, sub: `${(b.fixed || []).length} al mese` })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="moneyBudget"', icon: "chart", title: "Budget", val: budgetTot ? `${Math.round(budgetTot - m.spentTotal)}<small> €</small>` : "–", sub: budgetTot ? "ti restano" : "da impostare" })}
      ${addTile("quickLog", "Segna una spesa o entrata")}
    </div></main>`;
}

// ---------- Tu ----------
const VOICES_M = [["Orus", "decisa, da allenatore"], ["Charon", "calma e informativa"], ["Fenrir", "energica"], ["Puck", "allegra"], ["Iapetus", "chiara"], ["Algieba", "morbida"], ["Alnilam", "ferma"], ["Rasalgethi", "da narratore"], ["Sadaltager", "competente"], ["Enceladus", "sussurrata"], ["Umbriel", "rilassata"], ["Achird", "amichevole"], ["Algenib", "roca"], ["Schedar", "pacata"]];
const VOICES_F = [["Kore", "decisa"], ["Aoede", "fresca"], ["Leda", "giovane"], ["Zephyr", "luminosa"], ["Callirrhoe", "tranquilla"], ["Autonoe", "chiara"], ["Despina", "morbida"], ["Erinome", "nitida"], ["Laomedeia", "vivace"], ["Achernar", "dolce"], ["Pulcherrima", "diretta"], ["Vindemiatrix", "gentile"], ["Sulafat", "calda"], ["Gacrux", "matura"]];

function meView() {
  const d = S.data;
  const p = d.profile;
  const g = d.game;
  const ws = d.weekScore;
  const lastRep = d.reports.find((r) => r.kind !== "monthly");
  const verdict = (pct) => (pct >= 85 ? "Settimana seria. Continua così." : pct >= 65 ? "Discreta, ma puoi fare di più." : pct >= 40 ? "Troppe cose saltate. Va sistemata." : "Così non va. Si riparte da domani.");
  return `<main class="screen">${topbarHtml(esc(p.name || "Tu"), esc(p.email))}
    <section class="card led score-card">
      <p class="tiny muted">Voto della settimana${ws ? ` · ${ws.done}/${ws.planned} attività` : ""}</p>
      <div class="row between" style="align-items:flex-end"><div class="num score">${ws ? ws.pct + "<small>%</small>" : "–"}</div>${ring(g.progress, 56, g.level)}</div>
      <p style="margin-top:6px">${ws && ws.planned >= 3 ? verdict(ws.pct) : "Il voto si calcola man mano che passano le attività della settimana."}</p>
      <p class="small muted" style="margin-top:6px">${g.points} punti · serie ${g.streak} ${g.streak === 1 ? "giorno" : "giorni"} · record ${g.best}</p>
    </section>
    <div class="tiles" style="margin-top:14px">
      ${tile({ act: "openSheet", attrs: 'data-sheet="meCoach"', icon: "coach", title: "Coach", sub: `${d.memory.length} ricordi · tono e voce` })}
      ${tile({ act: "openModules", icon: "spark", title: "Moduli", sub: "accendi solo ciò che serve" })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="routine"', icon: "agenda", title: "Routine", val: d.plan.routine.length, sub: "attività a settimana" })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="meReports"', icon: "chart", title: "Report", val: lastRep?.score !== undefined ? `${lastRep.score}<small>%</small>` : d.reports.length || "–", sub: lastRep ? "ultima domenica" : "arriva domenica sera" })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="mePlan"', icon: "edit", title: "Il tuo piano", sub: "esami, lingue, date" })}
      ${tile({ act: "openSheet", attrs: 'data-sheet="meAccount"', icon: "user", title: "Account", sub: "notifiche, esci" })}
    </div></main>`;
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
    render() {
      const b = S.draft;
      const busy = S.busy?.body;
      return `${head("Il tuo corpo", "Il coach prepara le schede in base a obiettivo e fase.")}
        <div class="stack">
          <div><p class="small muted" style="margin-bottom:8px">Obiettivo</p><div class="chips">${Object.entries(GOAL_LABEL).map(([k, l]) => `<button class="chip${b.goal === k ? " on" : ""}" data-act="draftSet" data-path="goal" data-v="${k}">${l}</button>`).join("")}</div></div>
          ${field("Su cosa insistere", bindInput("focus", "text", 'placeholder="Es. gambe e fiato"'))}
          <div class="form-grid">${field("Altezza (cm)", bindInput("height", "number"))}${field("Peso oggi (kg)", bindInput("weightStart", "number"))}${field("Peso obiettivo", bindInput("weightGoal", "number"))}${field("Allenamenti/sett.", bindInput("daysPerWeek", "number"))}</div>
          ${field("Esperienza", bindInput("background", "text", 'placeholder="Es. 20 anni di judo agonistico, fermo da 2 anni"'))}
          <div><p class="small muted" style="margin-bottom:8px">Come stai adesso</p><div class="chips">${["limitata", "recupero", "completa"].map((p) => `<button class="chip${b.phase === p ? " on" : ""}" data-act="draftSet" data-path="phase" data-v="${p}">${PHASE_LABEL[p]}</button>`).join("")}</div><p class="small muted" style="margin-top:8px">${PHASE_HELP[b.phase] || ""}</p></div>
          ${b.phase !== "completa" ? `${field("Infortunio o limitazione", bindInput("limitation", "text", 'placeholder="Es. gesso alla gamba destra"'))}${field("Fino a quando (circa)", bindInput("limitationUntil", "date"))}<p class="tiny muted">In fase limitata il coach non mette mai esercizi sulla parte infortunata. Chiedi comunque all'ortopedico cosa puoi fare.</p>` : ""}
          <button class="btn primary block" data-act="saveBody" ${busy ? "disabled" : ""}>${busy ? `<span class="spin-s"></span>Salvo…` : "Salva"}</button>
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

// ---------- Fogli di dettaglio dei riquadri ----------
const listRow = (act, title, sub, extra = "") => `<button class="list-btn" data-act="${act}" ${extra}><span><span>${title}</span>${sub ? `<br><span class="small muted">${sub}</span>` : ""}</span>${ic("chev")}</button>`;
const PHASE_HELP = {
  limitata: "Hai un infortunio: alleni solo quello che puoi, senza mai toccare la parte infortunata.",
  recupero: "L'infortunio è passato: la parte infortunata riparte piano, il resto si allena normalmente.",
  completa: "Ti alleni normalmente, con i carichi che salgono.",
};

Object.assign(SHEETS, {
  mission: {
    render({ m }) {
      const mission = (S.data.plan.missions || []).find((x) => x.id === m);
      if (!mission) return head("Missione");
      return `${head(esc(mission.title))}${missionCard(mission)}`;
    },
  },
  thesis: {
    render() {
      const th = S.data.plan.study?.thesis;
      return `${head(esc(th?.title || "Tesi"), th?.deadline ? "consegna " + shortDate(th.deadline) : "")}${th ? thesisCard(th) : ""}`;
    },
  },
  goals: {
    render() {
      const goals = S.data.plan.goals || [];
      return `${head("Obiettivi")}${goals
        .map((gl, gi) => `<div class="card" style="margin-bottom:10px"><b>${esc(gl.title)}</b>${gl.milestones.map((x, mi) => `<button class="list-btn" data-act="toggleMilestone" data-g="${gi}" data-m="${mi}" style="padding:8px 2px"><span class="small ${x.done ? "faint" : ""}" style="${x.done ? "text-decoration:line-through" : ""}">${esc(x.title)}</span><span class="check ${x.done ? "done" : ""}" style="width:24px;height:24px">${ic("check")}</span></button>`).join("")}</div>`)
        .join("")}<button class="btn small ghost" data-act="editSection" data-section="goals">Modifica</button>`;
    },
  },
  doneMissions: {
    render() {
      return `${head("Missioni compiute")}${(S.data.plan.missions || []).filter((m) => m.done).map((m) => `<div class="card row between" style="margin-bottom:8px"><span>${esc(m.title)}</span><span class="pill ok">Compiuta</span></div>`).join("")}`;
    },
  },
  language: {
    render({ code }) {
      const L = (S.data.plan.languages || []).find((l) => l.code === code);
      return `${head(esc(L?.name || "Lingua"))}${languageBlock(code)}`;
    },
  },

  bodyPhase: {
    render() {
      const b = S.data.plan.body;
      const phases = ["limitata", "recupero", "completa"];
      return `${head("Come stai", "Le schede cambiano in base a questo")}
        <div class="card" style="padding:2px 14px">${phases.map((p) => `<button class="list-btn" data-act="bodyPhase" data-phase="${p}"><span><span style="${p === b.phase ? "color:var(--acc);font-weight:600" : ""}">${PHASE_LABEL[p]}</span><br><span class="small muted">${PHASE_HELP[p]}</span></span>${p === b.phase ? `<span class="check done" style="width:26px;height:26px;flex:none">${ic("check")}</span>` : ""}</button>`).join("")}</div>
        ${b.limitation ? `<p class="small" style="margin-top:12px">${esc(b.limitation)}${b.limitationUntil ? ` · fino al ${shortDate(b.limitationUntil)}` : ""}</p>` : ""}
        ${b.phaseNote ? `<p class="small muted" style="margin-top:8px">${esc(b.phaseNote)}</p>` : ""}`;
    },
  },
  bodyWorkouts: {
    render() {
      const ws = bodyWorkoutsList();
      return `${head("Le schede", PHASE_LABEL[S.data.plan.body?.phase] || "")}
        ${ws.length ? ws.map((w) => `<div class="card" style="margin-bottom:10px"><div class="row between"><b>${esc(w.name)}</b><span class="tiny muted">${w.exercises.length} esercizi</span></div>${w.focus ? `<p class="small muted">${esc(w.focus)}</p>` : ""}${w.exercises.map((e) => `<div class="row between small" style="margin-top:8px;flex-wrap:nowrap"><span>${esc(e.name)}</span><span class="faint" style="flex:none">${e.sets}×${esc(e.reps)}${e.rest ? " · " + esc(e.rest) : ""}</span></div>`).join("")}</div>`).join("") : `<p class="muted">Nessuna scheda per questa fase.</p>`}
        <button class="btn primary block" style="margin-top:8px" data-act="bodyWorkouts" ${S.data.plan.body?.building ? "disabled" : ""}>${S.data.plan.body?.building ? `<span class="spin-s"></span>Preparo le schede…` : ws.length ? "Rifai le schede" : "Prepara le schede"}</button>
        <p class="tiny muted" style="margin-top:10px">In palestra apri l'attività dalla giornata: trovi la scheda di oggi, a rotazione.</p>`;
    },
  },
  bodyProtein: {
    render() {
      const b = S.data.plan.body;
      const prot = sumOf(S.data.logsToday.filter((l) => l.type === "proteine").map((l) => l.value));
      const meals = (S.data.stats14.meals || []).slice(-4);
      return `${head("Proteine di oggi")}
        <div class="num" style="font-size:48px;font-weight:700">${Math.round(prot)}<span class="faint" style="font-size:18px">${b.proteinTarget ? " / " + b.proteinTarget : ""} g</span></div>
        ${b.proteinTarget ? `<div class="bar ${prot >= b.proteinTarget ? "ok" : "now"}" style="margin-top:8px"><i style="width:${Math.min(100, (prot / b.proteinTarget) * 100)}%"></i></div>` : ""}
        <div class="row" style="margin-top:14px"><button class="btn grow" data-act="addProtein" data-g="20">+20 g</button><button class="btn grow" data-act="addProtein" data-g="30">+30 g</button><button class="btn grow" data-act="quickLog" data-type="pasto">Pasto</button></div>
        <p class="small muted" style="margin-top:10px">20 g ≈ 3 uova, uno yogurt greco grande o 100 g di petto di pollo.</p>
        ${meals.length ? `<div class="section-head" style="margin-top:14px"><h3>Ultimi pasti</h3></div>${meals.map((x) => `<p class="small" style="margin-top:6px">${esc(x.note)} <span class="faint">${x.date.slice(8)}/${x.date.slice(5, 7)}</span></p>`).join("")}` : ""}`;
    },
  },
  bodyWeight: {
    render() {
      const b = S.data.plan.body;
      const ws = bodyWeights();
      const last = ws[ws.length - 1]?.value ?? b.weightStart;
      return `${head("Peso")}
        <div class="stat-row"><div class="stat" style="background:var(--s2)"><div class="v">${b.weightStart ?? "–"}<small>kg</small></div><div class="k">partenza</div></div><div class="stat" style="background:var(--s2)"><div class="v">${last ?? "–"}<small>kg</small></div><div class="k">ultimo</div></div><div class="stat" style="background:var(--s2)"><div class="v">${b.weightGoal ?? "–"}<small>kg</small></div><div class="k">obiettivo</div></div></div>
        ${ws.length > 1 ? barChart(ws.slice(-10).map((w) => w.value), { labels: ws.slice(-10).map((w) => w.date.slice(8)), height: 100, color: "var(--acc)" }) : `<p class="small muted" style="margin-top:12px">Pesati una volta a settimana, la mattina: qui vedi l'andamento.</p>`}
        <button class="btn primary block" style="margin-top:14px" data-act="quickLog" data-type="peso">Pesati</button>`;
    },
  },
  bodyStats: {
    render() {
      const s = S.data.stats14;
      const labels = s.days.map((x) => DOW_SHORT[dowOf(x)][0].toUpperCase());
      return `${head("Allenamenti", "ultimi 14 giorni")}${barChart(s.workouts, { labels, height: 100, color: "var(--acc)" })}
        <p class="small muted">${sumOf(s.workouts.slice(-7))} allenamenti negli ultimi 7 giorni · sonno medio ${s.sleepAvg ?? "–"} h</p>`;
    },
  },

  moneyIncome: {
    render() {
      const m = S.data.statsMonth;
      const rows = Object.entries(m.incomeByCat || {});
      return `${head("Entrate del mese", fmtEur(m.income))}${rows.length ? `<div class="card">${rows.map(([k, v]) => `<div class="row between" style="margin:6px 0"><span>${esc(k)}</span><b>${fmtEur(v)}</b></div>`).join("")}</div>` : `<p class="muted">Nessuna entrata segnata questo mese.</p>`}
        <button class="btn primary block" style="margin-top:14px" data-act="quickLog" data-type="entrata">+ Entrata</button>`;
    },
  },
  moneySpent: {
    render() {
      const m = S.data.statsMonth;
      const rows = Object.entries(m.spentByCat || {}).sort((a, b) => b[1] - a[1]);
      return `${head("Spese del mese", fmtEur(m.spentTotal))}${rows.length ? `<div class="card">${rows.map(([k, v]) => `<div class="row between" style="margin:6px 0"><span>${esc(k)}</span><b>${fmtEur(v)}</b></div>`).join("")}</div>` : `<p class="muted">Nessuna spesa segnata questo mese.</p>`}
        <button class="btn primary block" style="margin-top:14px" data-act="quickLog" data-type="spesa">+ Spesa</button>`;
    },
  },
  moneySavings: {
    render() {
      const sg = S.data.plan.budget?.savingsGoal;
      if (!sg) return head("Risparmio");
      const saved = Number(sg.saved) || 0;
      const left = Math.max(0, sg.target - saved);
      const months = sg.deadline ? Math.max(1, Math.ceil(daysBetween(S.data.today, sg.deadline) / 30)) : null;
      return `${head(esc(sg.title), sg.deadline ? "entro " + shortDate(sg.deadline) : "")}
        <div class="num" style="font-size:48px;font-weight:700">${Math.round(saved)}<span class="faint" style="font-size:18px"> / ${sg.target} €</span></div>
        <div class="bar ok" style="margin-top:8px"><i style="width:${sg.target ? Math.min(100, (saved / sg.target) * 100) : 0}%"></i></div>
        <p style="margin-top:12px">${left ? `Mancano ${fmtEur(left)}${months ? `: circa <b>${fmtEur(Math.ceil(left / months))} al mese</b>.` : "."}` : "Obiettivo raggiunto."}</p>
        <button class="btn primary block" style="margin-top:14px" data-act="quickLog" data-type="risparmio">Metti da parte</button>
        <button class="btn ghost block" style="margin-top:8px" data-act="editSection" data-section="budget">Cambia obiettivo</button>`;
    },
  },
  moneyFixed: {
    render() {
      const b = S.data.plan.budget || {};
      const fixed = [...(b.fixed || [])].sort((x, y) => x.day - y.day);
      return `${head("Uscite fisse", fmtEur(sumOf(fixed.map((f) => f.amount))) + " al mese")}${fixed.length ? `<div class="card">${fixed.map((f) => `<div class="row between" style="margin:6px 0"><span>${esc(f.title)} <span class="faint small">il ${f.day}</span></span><b>${fmtEur(f.amount)}</b></div>`).join("")}</div>` : `<p class="muted">Abbonamenti, telefono, palestra: aggiungili e ti avviso il giorno in cui escono.</p>`}
        <button class="btn block" style="margin-top:14px" data-act="editSection" data-section="budget">Modifica</button>`;
    },
  },
  moneyBudget: {
    render() {
      const m = S.data.statsMonth;
      const cats = Object.entries(S.data.plan.budget?.categories || {});
      return `${head("Budget del mese")}${cats.length ? cats.map(([k, v]) => { const sp = m.spentByCat[k] || 0; const r = v ? sp / v : 0; return `<div style="margin-top:12px"><div class="row between small"><span>${esc(k)}</span><span style="${r > 1 ? "color:var(--bad)" : ""}">${Math.round(sp)} / ${v} €</span></div><div class="bar ${r > 1 ? "bad" : r > 0.8 ? "now" : "ok"}" style="margin-top:5px"><i style="width:${Math.min(100, r * 100)}%"></i></div></div>`; }).join("") : `<p class="muted">Dai un tetto alle categorie di spesa (cibo, uscite...).</p>`}
        <button class="btn block" style="margin-top:16px" data-act="editSection" data-section="budget">Modifica budget</button>`;
    },
  },

  meCoach: {
    render() {
      const d = S.data;
      return `${head("Coach")}<div class="card" style="padding:2px 14px">
        ${listRow("openSheet", "Cosa sa di te", `${d.memory.length} ricordi`, 'data-sheet="memory"')}
        ${listRow("openSheet", "Tono, solleciti e voce", "", 'data-sheet="settings"')}
        ${listRow("openSheet", "Voce del coach", esc(d.profile.settings?.voice || "Orus"), 'data-sheet="voicePick"')}
        ${listRow("openCosts", "Quanto spendi con Gemini", "stima del mese")}
        ${listRow("openSheet", "Il profilo che il coach ha di te", "", 'data-sheet="profileSummary"')}
      </div><p class="small muted" style="margin-top:12px">Puoi chiedere tutto direttamente al coach: "togli lo spagnolo", "parlami a voce", "sposta la palestra alle 17".</p>`;
    },
  },
  voicePick: {
    render() {
      const cur = S.data.profile.settings?.voice || "Orus";
      const row = ([v, d]) => `<div class="list-row"><button class="grow" style="text-align:left" data-act="pickVoice" data-v="${v}"><b>${v}</b>${v === cur ? ' <span class="tag">in uso</span>' : ""}<br><span class="small muted">${d}</span></button><button class="btn small" data-act="tryVoice" data-v="${v}">${ic("speaker")}Prova</button></div>`;
      return `${head("Voce del coach", "vale per la chiamata e per le risposte lette")}
        <h3 style="margin:6px 0">Maschili</h3><div class="card" style="padding:2px 14px">${VOICES_M.map(row).join("")}</div>
        <h3 style="margin:14px 0 6px">Femminili</h3><div class="card" style="padding:2px 14px">${VOICES_F.map(row).join("")}</div>
        <p class="small muted" style="margin-top:12px">Puoi anche dirlo al coach: "cambia voce, mettine una femminile e calma".</p>`;
    },
  },
  costs: {
    render({ data }) {
      if (!data) return `${head("Quanto spendi con Gemini")}<p class="muted"><span class="spin-s"></span> calcolo…</p>`;
      const [cur, ...prev] = data.months;
      return `${head("Quanto spendi con Gemini", "stima")}
        <section class="card led"><p class="tiny muted">Questo mese</p><div class="num">${cur.eur.toFixed(2).replace(".", ",")}<small> €</small></div><p class="small muted">circa ${cur.usd.toFixed(2)} $</p></section>
        ${cur.parts.length ? `<div class="card" style="padding:2px 14px;margin-top:12px">${cur.parts.map((p) => `<div class="list-row"><span class="grow">${esc(p.label)}<br><span class="small muted">${p.calls} usi</span></span><b>${p.eur.toFixed(2).replace(".", ",")} €</b></div>`).join("")}</div>` : ""}
        ${prev.some((m) => m.usd) ? `<div class="card" style="padding:2px 14px;margin-top:12px">${prev.filter((m) => m.usd).map((m) => `<div class="list-row"><span class="grow">${m.month}</span><b>${m.eur.toFixed(2).replace(".", ",")} €</b></div>`).join("")}</div>` : ""}
        <p class="small muted" style="margin-top:12px">${esc(data.note)} Conto da quando ho attivato il contatore (28 novembre).</p>`;
    },
  },
  meReports: {
    render() {
      const d = S.data;
      return `${head("Report")}${d.reports.length ? `<div class="card" style="padding:2px 14px">${d.reports.slice(0, 12).map((r, i) => listRow("openSheet", `<b>${esc(r.title)}</b>`, `${r.kind === "monthly" ? "Mese" : "Settimana"} · ${itDate(r.to, false)}${r.score !== undefined ? ` · ${r.score}%` : ""}`, `data-sheet="report" data-i="${i}"`)).join("")}</div>` : `<p class="muted">Il primo report arriva domenica sera, con il voto sincero della settimana.</p>`}`;
    },
  },
  mePlan: {
    render() {
      const d = S.data;
      return `${head("Il tuo piano")}<div class="card" style="padding:2px 14px">
        ${listRow("tab", "Agenda della settimana", "", 'data-tab="agenda"')}
        ${listRow("editSection", "Esami e tesi", "", 'data-section="study"')}
        ${listRow("editSection", "Lingue", d.plan.languages.map((l) => l.name).join(", "), 'data-section="languages"')}
        ${listRow("editSection", "Date importanti", `${d.plan.importantDates.length} date`, 'data-section="importantDates"')}
        ${modOn("fumo") ? listRow("editSection", "Sigarette", d.plan.smoking?.active ? `limite di oggi: ${d.smoking.limit ?? "—"}` : "non attivo", 'data-section="smoking"') : ""}
        ${modOn("acqua") ? listRow("editSection", "Acqua", d.plan.water?.enabled ? `ogni ${d.plan.water.everyHours} ore` : "spento", 'data-section="water"') : ""}
      </div>
      <div class="stack" style="margin-top:14px"><button class="btn block" data-act="regenPlan">Rifai il piano da capo</button><button class="btn ghost block" data-act="redoInterview">Rifai l'intervista iniziale</button></div>`;
    },
  },
  meAccount: {
    render() {
      const d = S.data;
      return `${head("Account", esc(d.profile.email))}<div class="card" style="padding:2px 14px">
        ${listRow("enablePush", "Notifiche", d.pushDevices ? `attive su ${d.pushDevices} ${d.pushDevices === 1 ? "dispositivo" : "dispositivi"}` : "non attive")}
        ${d.pushDevices ? listRow("testPush", "Manda una notifica di prova", "") : ""}
      </div><button class="btn danger block" style="margin-top:14px" data-act="logout">Esci</button>
      <div class="card" style="margin-top:18px"><h3>Ricomincia da capo</h3><p class="small muted" style="margin-top:6px">Cancella tutto: routine, missioni, corsi, memoria del coach, chat, statistiche e punti. Restano solo email, password e notifiche. Poi riparti dalle domande iniziali, come la prima volta.</p><button class="btn danger block" style="margin-top:12px" data-act="resetAccount">Ricomincia da capo</button></div>`;
    },
  },
});
