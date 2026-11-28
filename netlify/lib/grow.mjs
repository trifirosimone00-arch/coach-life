// Missioni, corpo e corsi "Carica e studia": la parte che costruisce i piani con l'AI.
import { getJSON, setJSON, update, K, shortId } from "./db.mjs";
import { nowParts, addDays, daysBetween, itDate } from "./time.mjs";
import { defaultPlan, defaultProfile, normMission, normPlan, missionStatus, MISSION_KINDS } from "./plan.mjs";
import { generate } from "./ai.mjs";
import { MODEL_SMART } from "./coach.mjs";

// ---------- Missioni ----------
const STEPS_SCHEMA = {
  type: "object",
  properties: {
    why: { type: "string", description: "Perché conta, una riga motivante" },
    steps: {
      type: "array",
      description: "Tappe in ordine, dalla prima (da oggi) all'ultima (prima della scadenza).",
      items: { type: "object", properties: { title: { type: "string" }, due: { type: "string", description: "YYYY-MM-DD" } }, required: ["title", "due"] },
    },
  },
  required: ["steps"],
};

function stepsPrompt({ title, kind, deadline, details, today, done = [] }) {
  const days = deadline ? daysBetween(today, deadline) : null;
  return `Oggi è ${itDate(today)} (${today}). Missione: "${title}" (tipo: ${kind}).${deadline ? ` Scadenza: ${deadline} (tra ${days} giorni).` : " Nessuna scadenza: proponi un ritmo sostenibile di 8-12 settimane."}
Dettagli dati dalla persona: ${details || "nessuno"}.
${done.length ? `Tappe già fatte: ${done.join("; ")}.` : ""}
Dividi la missione ALL'INDIETRO dalla scadenza fino a oggi in tappe concrete e verificabili (cosa fare, non intenzioni vaghe: "Scrivi il paragrafo 2.3 (4 pagine)", "Unità 5 dell'app di spagnolo + quiz"). Regole:
- Lascia gli ultimi giorni prima della scadenza per ripasso o revisione finale.
- Tappe giornaliere se mancano meno di 45 giorni, settimanali se di più. Massimo 35 tappe.
- La prima tappa deve essere fattibile già oggi o domani.
- Le date "due" vanno da oggi alla scadenza, mai oltre, in ordine crescente.
- Tutto in italiano, titoli brevi (max 12 parole).`;
}

// Crea subito la missione "in preparazione"; le tappe le calcola il lavoro in background.
export async function createMissionPlaceholder(uid, input) {
  const profile = await getJSON(K.profile(uid), defaultProfile);
  const today = nowParts(profile.tz).date;
  let deadline = /^\d{4}-\d{2}-\d{2}$/.test(input.deadline || "") ? input.deadline : null;
  if (deadline && deadline <= today) deadline = null;
  const m = normMission({ title: input.title, kind: input.kind, deadline, details: input.details, why: input.why || "", start: today, steps: [], building: true });
  await update(K.plan(uid), defaultPlan, (p) => {
    p.missions = [...(p.missions || []), m];
    return p;
  });
  return m;
}

export async function fillMission(uid, missionId) {
  const [profile, plan] = await Promise.all([getJSON(K.profile(uid), defaultProfile), getJSON(K.plan(uid), defaultPlan)]);
  const today = nowParts(profile.tz).date;
  const m = (plan.missions || []).find((x) => x.id === missionId);
  if (!m) return;
  try {
    const gen = await generate("mission_plan", STEPS_SCHEMA, stepsPrompt({ title: m.title, kind: m.kind, deadline: m.deadline, details: m.details, today }), { maxTokens: 5000 });
    const steps = cleanSteps(gen.steps, today, m.deadline);
    await update(K.plan(uid), defaultPlan, (p) => {
      const x = p.missions.find((y) => y.id === missionId);
      if (x) Object.assign(x, normMission({ ...x, steps, why: x.why || gen.why || "", building: false, error: null }));
      return p;
    });
  } catch (e) {
    await update(K.plan(uid), defaultPlan, (p) => {
      const x = p.missions.find((y) => y.id === missionId);
      if (x) {
        x.building = false;
        x.error = "Non sono riuscito a calcolare le tappe";
      }
      return p;
    });
    throw e;
  }
}

function cleanSteps(steps, today, deadline) {
  return (steps || [])
    .filter((s) => s.title)
    .map((s) => ({ title: s.title, due: /^\d{4}-\d{2}-\d{2}$/.test(s.due || "") ? (s.due < today ? today : deadline && s.due > deadline ? deadline : s.due) : null }))
    .slice(0, 40);
}

export async function createMission(uid, input) {
  const profile = await getJSON(K.profile(uid), defaultProfile);
  const today = nowParts(profile.tz).date;
  const kind = MISSION_KINDS.includes(input.kind) ? input.kind : "altro";
  let deadline = /^\d{4}-\d{2}-\d{2}$/.test(input.deadline || "") ? input.deadline : null;
  if (deadline && deadline <= today) deadline = null;
  let gen = { steps: input.steps || [], why: input.why || "" };
  if (!gen.steps.length) gen = await generate("mission_plan", STEPS_SCHEMA, stepsPrompt({ title: input.title, kind, deadline, details: input.details, today }), { maxTokens: 5000 });
  const steps = (gen.steps || [])
    .filter((s) => s.title)
    .map((s) => ({ title: s.title, due: /^\d{4}-\d{2}-\d{2}$/.test(s.due || "") ? (s.due < today ? today : deadline && s.due > deadline ? deadline : s.due) : null }))
    .slice(0, 40);
  const m = normMission({ title: input.title, kind, deadline, details: input.details, why: input.why || gen.why, start: today, steps, courseId: input.courseId || null });
  await update(K.plan(uid), defaultPlan, (p) => {
    p.missions = [...(p.missions || []), m];
    return p;
  });
  return m;
}

// Rifà la tabella di marcia delle tappe non ancora fatte, partendo da oggi.
export async function replanMission(uid, missionId) {
  const [profile, plan] = await Promise.all([getJSON(K.profile(uid), defaultProfile), getJSON(K.plan(uid), defaultPlan)]);
  const today = nowParts(profile.tz).date;
  const m = (plan.missions || []).find((x) => x.id === missionId);
  if (!m) throw new Error("Missione non trovata");
  const doneSteps = m.steps.filter((s) => s.done);
  const todo = m.steps.filter((s) => !s.done).map((s) => s.title);
  const gen = await generate(
    "mission_plan",
    STEPS_SCHEMA,
    `${stepsPrompt({ title: m.title, kind: m.kind, deadline: m.deadline, details: m.details, today, done: doneSteps.map((s) => s.title) })}
La persona è in ritardo. Tappe ancora da fare (puoi accorparle o snellirle, ma senza perdere nulla di essenziale): ${todo.join("; ")}.
Ridistribuisci SOLO quelle ancora da fare da oggi alla scadenza.`,
    { maxTokens: 5000 }
  );
  const fresh = (gen.steps || []).filter((s) => s.title).map((s) => ({ title: s.title, due: s.due && s.due < today ? today : s.due }));
  await update(K.plan(uid), defaultPlan, (p) => {
    const x = p.missions.find((y) => y.id === missionId);
    if (x) Object.assign(x, normMission({ ...x, steps: [...doneSteps, ...fresh] }));
    return p;
  });
  return true;
}

export function missionsForContext(plan, today) {
  return (plan.missions || [])
    .filter((m) => !m.done)
    .map((m) => {
      const st = missionStatus(m, today);
      const label = st.state === "indietro" ? `INDIETRO di ${st.daysLate} giorni` : st.state === "avanti" ? "avanti sulla tabella" : "in linea";
      return `- [${m.id}] ${m.title}${m.deadline ? ` (scadenza ${m.deadline}, tra ${st.daysLeft} giorni)` : ""}: ${st.done}/${st.total} tappe, ${label}. Prossima tappa: ${st.next ? `[${st.next.id}] ${st.next.title}${st.next.due ? " entro " + st.next.due : ""}` : "nessuna"}.`;
    })
    .join("\n");
}

// ---------- Corpo ----------
const WORKOUTS_SCHEMA = {
  type: "object",
  properties: {
    note: { type: "string", description: "2-3 frasi: come funziona questa fase e a cosa fare attenzione" },
    proteinTarget: { type: "number", description: "grammi di proteine al giorno consigliati" },
    workouts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          focus: { type: "string" },
          exercises: { type: "array", items: { type: "object", properties: { name: { type: "string" }, sets: { type: "number" }, reps: { type: "string" }, rest: { type: "string" }, notes: { type: "string" } }, required: ["name", "sets", "reps"] } },
        },
        required: ["name", "exercises"],
      },
    },
  },
  required: ["workouts"],
};

const PHASE_TEXT = {
  limitata: "FASE LIMITATA da un infortunio: alleni SOLO ciò che è sicuro senza toccare la parte infortunata (esercizi da seduto o alle macchine, niente carico, niente equilibrio in piedi se coinvolge le gambe). Prudenza massima.",
  recupero: "FASE DI RECUPERO dopo l'infortunio: la parte infortunata riparte piano (mobilità, isometrie, carichi leggeri, progressione graduale), come indicato dal fisioterapista; il resto del corpo può allenarsi normalmente.",
  completa: "FASE COMPLETA: allenamento completo con progressione dei carichi.",
};

export async function setBodyBuilding(uid, on) {
  await update(K.plan(uid), defaultPlan, (p) => {
    if (p.body) p.body.building = !!on;
    return p;
  });
}

export async function generateWorkouts(uid) {
  const plan = await getJSON(K.plan(uid), defaultPlan);
  const b = plan.body;
  if (!b) throw new Error("Prima imposta il tuo obiettivo nella sezione Corpo");
  const gen = await generate(
    "workouts",
    WORKOUTS_SCHEMA,
    `Crea le schede di allenamento in palestra per questa persona.
Obiettivo: ${b.goal}${b.focus ? ` (in particolare: ${b.focus})` : ""}. Allenamenti a settimana: ${b.daysPerWeek}.
Dati: ${b.height ? b.height + " cm, " : ""}${b.weightStart ? b.weightStart + " kg" : ""}${b.weightGoal ? `, obiettivo ${b.weightGoal} kg` : ""}. Esperienza: ${b.background || "non indicata"}.
${PHASE_TEXT[b.phase]}${b.limitation ? ` Limitazione: ${b.limitation}${b.limitationUntil ? ` (fino al ${b.limitationUntil} circa)` : ""}.` : ""}
Crea ${Math.min(4, Math.max(2, b.daysPerWeek))} schede diverse (A, B...) da alternare, 5-7 esercizi ciascuna, nomi in italiano, serie, ripetizioni, recupero. Per il fiato aggiungi in fondo un blocco cardio compatibile con la fase. Indica anche le proteine giornaliere consigliate (circa 1,6-2 g per kg se l'obiettivo è la massa). Niente consigli medici: per un infortunio ricorda di seguire le indicazioni dell'ortopedico o del fisioterapista.`,
    { model: MODEL_SMART(), maxTokens: 5000 }
  );
  const workouts = (gen.workouts || []).map((w, i) => ({ ...w, id: `w-${b.phase}-${i + 1}`, phase: b.phase }));
  await update(K.plan(uid), defaultPlan, (p) => {
    // le schede delle altre fasi restano, quelle della fase attuale vengono sostituite
    const keep = (p.workouts || []).filter((w) => w.phase && w.phase !== b.phase);
    const next = normPlan({ ...p, workouts: [...keep, ...workouts], body: { ...p.body, building: false, proteinTarget: p.body?.proteinTarget || gen.proteinTarget || null, phaseNote: gen.note || "" } }, p);
    next.status = p.status;
    return next;
  });
  return { workouts, note: gen.note };
}

// ---------- Carica e studia ----------
export const COURSE_MAX_CHARS = 150000;

export async function getCourses(uid) {
  return getJSON(K.courses(uid), []);
}

export async function saveCourse(uid, course) {
  await update(K.courses(uid), [], (list) => {
    const i = list.findIndex((c) => c.id === course.id);
    if (i >= 0) list[i] = course;
    else list.push(course);
    return list;
  });
  return course;
}

const UNITS_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    units: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          from: { type: "number", description: "posizione (carattere) dove inizia nel testo" },
          summary: { type: "array", items: { type: "string" }, description: "4-8 punti chiave brevissimi" },
          rule: { type: "string", description: "la regola o idea più importante dell'unità, in una frase" },
          trick: { type: "string", description: "un trucco per ricordarla (mnemonico, rima, immagine)" },
        },
        required: ["title", "summary"],
      },
    },
  },
  required: ["units"],
};

const QUIZ_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: { q: { type: "string" }, options: { type: "array", items: { type: "string" } }, answer: { type: "number", description: "indice 0-based" }, explain: { type: "string" } },
        required: ["q", "options", "answer", "explain"],
      },
    },
  },
  required: ["questions"],
};

// Costruisce il corso: divide il materiale in unità e prepara le domande. Gira in background.
export async function buildCourse(uid, courseId) {
  const list = await getCourses(uid);
  const c = list.find((x) => x.id === courseId);
  if (!c) throw new Error("Corso non trovato");
  const text = (await getJSON(K.courseText(uid, courseId), "")) || "";
  try {
    const plan = await generate(
      "course_units",
      UNITS_SCHEMA,
      `Questo è il materiale di studio caricato da una persona${c.goal ? ` (obiettivo: ${c.goal})` : ""}. Dividilo in unità di studio (da 4 a 15, seguendo i capitoli o gli argomenti del materiale). Per ogni unità: titolo, punti chiave brevissimi e chiari (per chi ha poca memoria), la regola più importante e un trucco per ricordarla. Scrivi in italiano.\n\nMATERIALE:\n${text.slice(0, 90000)}`,
      { model: MODEL_SMART(), maxTokens: 8000 }
    );
    c.title = c.title || plan.title || "Corso";
    c.units = (plan.units || []).slice(0, 15).map((u, i) => ({ id: "u" + (i + 1), title: u.title, summary: u.summary || [], rule: u.rule || "", trick: u.trick || "", from: Number(u.from) || 0, questions: [], best: null }));
    c.status = "questions";
    await saveCourse(uid, c);
    // Domande per ogni unità, sul pezzo di testo che la riguarda
    const starts = c.units.map((u) => u.from).concat([text.length]);
    for (let i = 0; i < c.units.length; i++) {
      const u = c.units[i];
      const chunk = starts[i + 1] > u.from ? text.slice(u.from, starts[i + 1]) : "";
      try {
        const q = await generate(
          "quiz",
          QUIZ_SCHEMA,
          `Crea 12 domande a scelta multipla (4 opzioni, una sola giusta) sull'unità "${u.title}" di un corso${c.goal ? ` per: ${c.goal}` : ""}. Difficoltà crescente, come in un esame vero; spiegazione breve in italiano per ogni risposta. Usa SOLO il contenuto del materiale.\nPunti chiave: ${u.summary.join("; ")}\n${chunk ? `Testo dell'unità:\n${chunk.slice(0, 12000)}` : `Materiale completo (cerca la parte su "${u.title}"):\n${text.slice(0, 30000)}`}`,
          { maxTokens: 5000 }
        );
        u.questions = (q.questions || []).filter((x) => Array.isArray(x.options) && x.options.length >= 2 && Number.isInteger(Number(x.answer))).map((x) => ({ ...x, answer: Number(x.answer) }));
      } catch (e) {
        console.error("course quiz", u.title, e?.message);
      }
      c.progressBuild = i + 1;
      await saveCourse(uid, c);
    }
    c.status = "ready";
    await saveCourse(uid, c);
    // Se c'è una data d'esame, il corso diventa anche una missione con le unità in calendario
    if (c.examDate && !c.missionId) {
      const profile = await getJSON(K.profile(uid), defaultProfile);
      const today = nowParts(profile.tz).date;
      const days = Math.max(1, daysBetween(today, c.examDate) - 2);
      const n = c.units.length;
      const steps = c.units.map((u, i) => ({ title: `${u.title} + quiz`, due: addDays(today, Math.floor(((i + 1) * days) / (n + 1))) }));
      steps.push({ title: "Simulazione d'esame completa", due: addDays(c.examDate, -2) });
      steps.push({ title: "Ripasso degli errori", due: addDays(c.examDate, -1) });
      const m = await createMission(uid, { title: `Esame: ${c.title}`, kind: "esame", deadline: c.examDate, details: c.goal, steps, courseId: c.id, why: "Arrivare all'esame preparato, unità dopo unità." });
      c.missionId = m.id;
      await saveCourse(uid, c);
    }
    return c;
  } catch (e) {
    c.status = "error";
    c.error = String(e?.message || e).slice(0, 200);
    await saveCourse(uid, c);
    throw e;
  }
}

export function newCourse({ title, goal, examDate, kind = "upload", url = "" }) {
  return {
    id: shortId("co"),
    title: String(title || "").slice(0, 100),
    goal: String(goal || "").slice(0, 200),
    examDate: /^\d{4}-\d{2}-\d{2}$/.test(examDate || "") ? examDate : null,
    kind, // upload | link
    url: String(url || "").slice(0, 500),
    status: kind === "link" ? "ready" : "building",
    units: [],
    exams: [],
    created: Date.now(),
  };
}

export function coursesForContext(courses) {
  return courses
    .filter((c) => c.status !== "error")
    .map((c) => (c.kind === "link" ? `- [${c.id}] ${c.title} (corso collegato)` : `- [${c.id}] ${c.title}: ${c.units.filter((u) => (u.best ?? 0) >= 0.6).length}/${c.units.length} unità superate${c.examDate ? `, esame il ${c.examDate}` : ""}`))
    .join("\n");
}
