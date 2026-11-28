// Lingue: parola del giorno, flashcard, quiz settimanale, frasi utili.
import { userFrom } from "../lib/auth.mjs";
import { getJSON, update, K, shortId } from "../lib/db.mjs";
import { json, fail, body } from "../lib/http.mjs";
import { nowParts, addDays, weekStart } from "../lib/time.mjs";
import { defaultPlan, defaultProfile, addPoints, addLogs } from "../lib/plan.mjs";
import { snapshot } from "../lib/snapshot.mjs";
import { generate } from "../lib/ai.mjs";

const BOX_DAYS = [0, 1, 2, 4, 8, 16];

function langInfo(plan, code) {
  return (plan.languages || []).find((l) => l.code === code) || { code, name: code, level: "A2", goal: "" };
}

export default async (req) => {
  if (req.method !== "POST") return fail("Metodo non permesso", 405);
  const uid = await userFrom(req);
  if (!uid) return fail("Non autenticato", 401);
  const b = await body(req);
  try {
    const [profile, plan] = await Promise.all([getJSON(K.profile(uid), defaultProfile), getJSON(K.plan(uid), defaultPlan)]);
    const now = nowParts(profile.tz);
    const L = langInfo(plan, b.lang || plan.languages?.[0]?.code || "en");
    const who = `Studente italiano, livello ${L.level} in ${L.name}${L.goal ? `, obiettivo: ${L.goal}` : ""}${L.focus?.length ? `, focus: ${L.focus.join(", ")}` : ""}.`;
    const learn = await getJSON(K.learn(uid), {});
    const cur = learn[L.code] || { deck: [] };
    let extra = {};

    if (b.kind === "word") {
      if (!cur.word || cur.word.date !== now.date || b.refresh) {
        const recent = (cur.deck || []).slice(-60).map((c) => c.front).join(", ");
        const w = await generate(
          "word",
          { type: "object", properties: { word: { type: "string" }, translation: { type: "string" }, pronunciation: { type: "string", description: "pronuncia semplificata per italiani" }, example: { type: "string" }, exampleIt: { type: "string" }, tip: { type: "string", description: "uso o curiosità in una riga, in italiano" } }, required: ["word", "translation", "example", "exampleIt"] },
          `${who} Scegli la "parola o espressione del giorno" in ${L.name}, utile nella vita quotidiana e adatta al livello. Non ripetere queste: ${recent || "nessuna"}.`
        );
        cur.word = { ...w, date: now.date };
        cur.deck = [...(cur.deck || []), { id: shortId("k"), front: w.word, back: `${w.translation} — ${w.example}`, box: 0, due: now.date }];
      }
    } else if (b.kind === "phrases") {
      if (!cur.phrases || b.refresh) {
        const p = await generate(
          "phrases",
          { type: "object", properties: { groups: { type: "array", items: { type: "object", properties: { situation: { type: "string" }, phrases: { type: "array", items: { type: "object", properties: { text: { type: "string" }, it: { type: "string" }, pronunciation: { type: "string" } }, required: ["text", "it"] } } }, required: ["situation", "phrases"] } } }, required: ["groups"] },
          `${who} Crea 6 situazioni pratiche (es. ${L.goal ? "legate all'obiettivo: " + L.goal + ", " : ""}ristorante, trasporti, negozi, fare amicizia, lavoro/scuola, emergenze) con 6 frasi utili ciascuna in ${L.name}, con traduzione italiana e pronuncia semplificata.`
        );
        cur.phrases = { ts: Date.now(), groups: p.groups };
      }
    } else if (b.kind === "quiz") {
      const ws = weekStart(now.date);
      if (!cur.quiz || cur.quiz.week !== ws || b.refresh) {
        const q = await generate(
          "quiz",
          { type: "object", properties: { questions: { type: "array", items: { type: "object", properties: { q: { type: "string" }, options: { type: "array", items: { type: "string" } }, answer: { type: "number", description: "indice 0-based dell'opzione giusta" }, explain: { type: "string" } }, required: ["q", "options", "answer", "explain"] } } }, required: ["questions"] },
          `${who} Crea il quiz settimanale di livello: 10 domande a scelta multipla (4 opzioni) in ${L.name} di difficoltà crescente (grammatica, lessico, comprensione di brevi frasi), spiegazioni in italiano. Parole recenti studiate: ${(cur.deck || []).slice(-20).map((c) => c.front).join(", ")}.`
        );
        cur.quiz = { week: ws, questions: q.questions, result: null };
      }
    } else if (b.kind === "quizResult") {
      if (cur.quiz) {
        cur.quiz.result = { score: Number(b.score) || 0, total: cur.quiz.questions.length, ts: Date.now() };
        await addPoints(uid, 5 + Math.round((Number(b.score) || 0) * 2), `Quiz ${L.name}`);
        await addLogs(uid, profile.tz, [{ type: "lingua", value: 10, unit: "min", category: L.name, note: `Quiz: ${b.score}/${cur.quiz.questions.length}` }]);
      }
    } else if (b.kind === "moreCards") {
      const existing = (cur.deck || []).map((c) => c.front).join(", ");
      const c = await generate(
        "cards",
        { type: "object", properties: { cards: { type: "array", items: { type: "object", properties: { front: { type: "string" }, back: { type: "string" } }, required: ["front", "back"] } } }, required: ["cards"] },
        `${who} Crea 10 flashcard utili in ${L.name} (fronte: parola o frase in ${L.name}; retro: traduzione italiana + mini esempio). ${b.topic ? "Tema: " + b.topic + "." : ""} Evita: ${existing.slice(0, 1500)}.`
      );
      cur.deck = [...(cur.deck || []), ...c.cards.map((x) => ({ id: shortId("k"), front: x.front, back: x.back, box: 0, due: now.date }))];
    } else if (b.kind === "addCard") {
      cur.deck = [...(cur.deck || []), { id: shortId("k"), front: String(b.front || "").slice(0, 120), back: String(b.back || "").slice(0, 300), box: 0, due: now.date }];
    } else if (b.kind === "review") {
      const card = (cur.deck || []).find((c) => c.id === b.cardId);
      if (card) {
        card.box = b.correct ? Math.min(5, (card.box || 0) + 1) : 0;
        card.due = addDays(now.date, BOX_DAYS[card.box]);
        cur.reviewed = (cur.reviewed?.date === now.date ? cur.reviewed : { date: now.date, n: 0 });
        cur.reviewed.n++;
        if (cur.reviewed.n === 10) {
          await addPoints(uid, 5, `10 flashcard ${L.name}`);
          await addLogs(uid, profile.tz, [{ type: "lingua", value: 5, unit: "min", category: L.name, note: "Flashcard" }]);
        }
      }
    } else if (b.kind === "path") {
      if (!cur.path || b.refresh) {
        const r = await generate(
          "path",
          {
            type: "object",
            properties: {
              lessons: { type: "array", items: { type: "object", properties: { title: { type: "string" }, situation: { type: "string" } }, required: ["title"] } },
              scenarios: { type: "array", items: { type: "object", properties: { title: { type: "string" }, role: { type: "string", description: "chi interpreta il coach (es. barista)" }, setting: { type: "string" } }, required: ["title", "role"] } },
            },
            required: ["lessons", "scenarios"],
          },
          `${who} Crea un percorso di 30 lezioni brevi (15-20 minuti) in ${L.name}, dalla più facile alla più difficile, pensate per chi parte dal livello indicato e vuole arrivare a cavarsela${L.goal ? " per: " + L.goal : " nella vita quotidiana"}. Ogni lezione ha un titolo in italiano e la situazione pratica che prepara. Poi crea 8 scenari di conversazione realistici legati all'obiettivo (es. ordinare al bar, affittare una stanza, dal medico), con il ruolo che interpreta il coach.`
        );
        cur.path = { lessons: (r.lessons || []).slice(0, 40).map((x, i) => ({ n: i + 1, title: x.title, situation: x.situation || "" })), scenarios: (r.scenarios || []).slice(0, 12).map((x, i) => ({ id: "sc" + (i + 1), ...x })), ts: Date.now() };
        cur.lessons = {};
      }
    } else if (b.kind === "lesson") {
      const n = Number(b.n) || 1;
      const meta = cur.path?.lessons?.find((x) => x.n === n);
      if (!meta) return fail("Lezione non trovata");
      cur.lessons = cur.lessons || {};
      if (!cur.lessons[n]?.content || b.refresh) {
        const prev = (cur.path.lessons || []).filter((x) => x.n < n).slice(-5).map((x) => x.title).join(", ");
        const c = await generate(
          "lesson",
          {
            type: "object",
            properties: {
              intro: { type: "string", description: "1-2 frasi in italiano: cosa impari e perché ti serve" },
              vocab: { type: "array", items: { type: "object", properties: { word: { type: "string" }, it: { type: "string" }, pron: { type: "string", description: "pronuncia semplificata per italiani" } }, required: ["word", "it"] } },
              phrases: { type: "array", items: { type: "object", properties: { text: { type: "string" }, it: { type: "string" }, pron: { type: "string" } }, required: ["text", "it"] } },
              dialogue: { type: "array", items: { type: "object", properties: { who: { type: "string" }, text: { type: "string" }, it: { type: "string" } }, required: ["who", "text", "it"] } },
              tip: { type: "string", description: "una regola di grammatica o pronuncia spiegata semplice in italiano, con esempio" },
              quiz: { type: "array", items: { type: "object", properties: { q: { type: "string" }, options: { type: "array", items: { type: "string" } }, answer: { type: "number" }, explain: { type: "string" } }, required: ["q", "options", "answer", "explain"] } },
            },
            required: ["vocab", "phrases", "dialogue", "quiz"],
          },
          `${who} Lezione ${n} di ${L.name}: "${meta.title}" (situazione: ${meta.situation || meta.title}). Lezioni precedenti: ${prev || "nessuna"}. Crea: 8-10 parole utili con traduzione e pronuncia semplificata, 6 frasi pronte da usare, un dialogo breve (6-8 battute) nella situazione con traduzione, un consiglio di grammatica o pronuncia semplice, e un quiz di 6 domande (4 opzioni) per verificare. Tutto adatto al livello: frasi corte e parole frequenti.`,
          { maxTokens: 4000 }
        );
        cur.lessons[n] = { ...(cur.lessons[n] || {}), content: c };
      }
    } else if (b.kind === "lessonResult") {
      const n = Number(b.n) || 1;
      cur.lessons = cur.lessons || {};
      const l = (cur.lessons[n] ||= {});
      const ratio = (Number(b.score) || 0) / Math.max(1, Number(b.total) || 1);
      const first = !l.done && ratio >= 0.6;
      l.best = Math.max(l.best || 0, ratio);
      if (ratio >= 0.6) l.done = true;
      if (first) {
        await addPoints(uid, 10, `Lezione ${n} di ${L.name}`);
        await addLogs(uid, profile.tz, [{ type: "lingua", value: 15, unit: "min", category: L.name, note: `Lezione ${n}` }]);
      }
    } else if (b.kind === "roleplay") {
      const sc = cur.path?.scenarios?.find((x) => x.id === b.scenarioId);
      if (!sc) return fail("Scenario non trovato");
      if (b.reset || !cur.roleplay || cur.roleplay.scenarioId !== sc.id) cur.roleplay = { scenarioId: sc.id, turns: [] };
      const rp = cur.roleplay;
      const userText = String(b.message || "").trim().slice(0, 600);
      if (userText) rp.turns.push({ who: "me", text: userText });
      const history = rp.turns.slice(-16).map((t) => `${t.who === "me" ? "STUDENTE" : "TU"}: ${t.text}`).join("\n");
      const r = await generate(
        "turn",
        {
          type: "object",
          properties: {
            reply: { type: "string", description: `la tua battuta in ${L.name}, breve e semplice, nel ruolo` },
            it: { type: "string", description: "traduzione italiana della tua battuta" },
            correction: { type: "string", description: "se lo studente ha sbagliato: frase corretta + spiegazione in 1 riga in italiano; altrimenti stringa vuota" },
            hint: { type: "string", description: `un esempio di cosa potrebbe rispondere lo studente, in ${L.name}` },
            done: { type: "boolean", description: "true se la scena è conclusa in modo naturale" },
          },
          required: ["reply", "it"],
        },
        `${who} Stai facendo una conversazione di pratica. Scena: "${sc.title}"${sc.setting ? ` (${sc.setting})` : ""}. Tu interpreti: ${sc.role}. Parla SOLO in ${L.name} nella battuta, con frasi corte e parole facili adatte al livello, e porta avanti la scena con una domanda. ${rp.turns.length ? "" : "Inizia tu la scena con la prima battuta."}\n\nConversazione finora:\n${history || "(inizio)"}`,
        { maxTokens: 800 }
      );
      rp.turns.push({ who: "coach", text: r.reply, it: r.it || "", correction: r.correction || "", hint: r.hint || "" });
      if (userText && r.correction) rp.turns[rp.turns.length - 2].correction = r.correction;
      rp.done = !!r.done;
      if (rp.done && !rp.awarded) {
        rp.awarded = true;
        await addPoints(uid, 10, `Conversazione: ${sc.title}`);
        await addLogs(uid, profile.tz, [{ type: "lingua", value: 10, unit: "min", category: L.name, note: `Conversazione: ${sc.title}` }]);
      }
    } else if (b.kind === "deleteCard") {
      cur.deck = (cur.deck || []).filter((c) => c.id !== b.cardId);
    } else {
      return fail("Tipo sconosciuto");
    }
    await update(K.learn(uid), {}, (all) => ({ ...all, [L.code]: cur }));
    return json({ ok: true, ...extra, state: await snapshot(uid) });
  } catch (e) {
    console.error("learn error", e);
    return fail(/credit balance|billing|quota|insufficient/i.test(String(e?.message || "")) ? "Crediti AI finiti: ricaricali per far ripartire il coach." : e.message || "Errore", 500);
  }
};

export const config = { path: "/api/learn", method: ["POST"] };
