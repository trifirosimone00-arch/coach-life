/* Coach Life — azioni di Missioni, Studio, Corpo, Soldi e moduli. */
"use strict";

S.busy = {};
function setBusy(key, on) {
  S.busy[key] = on;
  render();
  renderSheet();
}

async function grow(kind, payload = {}) {
  const r = await api("/api/grow", { method: "POST", body: { kind, ...payload } });
  if (r.state) setData(r.state);
  return r;
}

async function learnApi(kind, payload = {}) {
  const r = await api("/api/learn", { method: "POST", body: { kind, lang: S.learnLang, ...payload } });
  if (r.state) setData(r.state);
  return r;
}

function shuffle(a) {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}

// ---------- Lettura dei file per "Carica e studia" ----------
let pdfLib = null;
async function loadPdfLib() {
  if (pdfLib) return pdfLib;
  await new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    s.onload = ok;
    s.onerror = () => ko(new Error("Non riesco a caricare il lettore PDF"));
    document.head.appendChild(s);
  });
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  pdfLib = window.pdfjsLib;
  return pdfLib;
}
async function fileToText(file) {
  if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
    const lib = await loadPdfLib();
    const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
    let out = "";
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      out += tc.items.map((i) => i.str).join(" ") + "\n\n";
    }
    return out;
  }
  return await file.text();
}
document.addEventListener("change", async (e) => {
  const t = e.target;
  if (!t.matches?.("[data-file='course']") || !S.draft) return;
  const files = [...(t.files || [])];
  if (!files.length) return;
  S.draft.reading = true;
  renderSheet();
  try {
    let text = "";
    for (const f of files) text += `\n\n=== ${f.name} ===\n\n` + (await fileToText(f));
    text = text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    S.draft.files = files.map((f) => f.name);
    S.draft.text = text;
    if (!S.draft.title) S.draft.title = files[0].name.replace(/\.[^.]+$/, "").slice(0, 60);
    if (text.length < 300) toast("Ho letto poco testo: se il PDF è fatto di immagini (scansioni) non riesco a leggerlo");
  } catch (err) {
    toast(err.message || "Non riesco a leggere il file");
  } finally {
    if (S.draft) S.draft.reading = false;
    renderSheet();
  }
});

// Finché un corso è in preparazione, aggiorna ogni tanto.
setInterval(() => {
  const building = (S.data?.courses || []).some((c) => c.status === "building" || c.status === "questions") || (S.data?.plan?.missions || []).some((m) => m.building) || !!S.data?.plan?.body?.building;
  if (building && document.visibilityState === "visible" && !S.chatBusy && !document.activeElement?.matches("textarea,input")) refresh();
}, 6000);

// ---------- Registrazione per le conversazioni in lingua ----------
const RP = {
  rec: null,
  chunks: [],
  stream: null,
  async toggle() {
    if (this.rec) return this.stop();
    unlockSpeech();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return toast("Permetti l'uso del microfono per parlare");
    }
    const mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((m) => MediaRecorder.isTypeSupported?.(m));
    this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.chunks = [];
    this.rec.ondataavailable = (ev) => ev.data.size && this.chunks.push(ev.data);
    this.rec.start();
    this.t0 = Date.now();
    stopSpeaking();
    S.sheet.props.rec = true;
    renderSheet();
  },
  async stop() {
    const rec = this.rec;
    this.rec = null;
    const done = new Promise((r) => (rec.onstop = r));
    rec.stop();
    await done;
    this.stream?.getTracks().forEach((t) => t.stop());
    if (S.sheet) S.sheet.props.rec = false;
    if (Date.now() - this.t0 < 700) {
      renderSheet();
      return toast("Messaggio troppo corto");
    }
    const blob = new Blob(this.chunks, { type: rec.mimeType || "audio/webm" });
    S.sheet.props.busy = true;
    renderSheet();
    try {
      const r = await api("/api/transcribe?lang=" + encodeURIComponent(S.learnLang || "en"), { method: "POST", raw: blob, headers: { "content-type": blob.type } });
      if (!r.text) throw new Error("Non ho sentito niente, riprova");
      await rpTurn(r.text);
    } catch (err) {
      if (S.sheet) S.sheet.props.busy = false;
      renderSheet();
      toast(err.message);
    }
  },
};

async function rpTurn(text, extra = {}) {
  const pr = S.sheet.props;
  pr.busy = true;
  pr.hint = false;
  renderSheet();
  try {
    await learnApi("roleplay", { scenarioId: pr.id, message: text, ...extra });
    const rp = S.data.learn?.[S.learnLang]?.roleplay;
    const last = rp?.turns?.[rp.turns.length - 1];
    if (last?.who === "coach") speak(last.text, langCode(S.learnLang));
  } catch (e) {
    toast(e.message);
  } finally {
    if (S.sheet?.name === "roleplay") {
      S.sheet.props.busy = false;
      renderSheet();
    }
  }
}

// Cosa aprire quando inizi un'attività (regole del coach, poi quelle di base dal titolo)
function activityTarget(it) {
  if (!it) return null;
  const t = String(it.title || "").toLowerCase();
  const rule = (S.data.plan?.activityLinks || []).find((r) => {
    const v = String(r.value || "").toLowerCase();
    return (r.type === "id" && (it.id === r.value || it.routineId === r.value)) || (r.type === "title" && v && t.includes(v)) || (r.type === "category" && it.category === r.value);
  });
  if (rule) return rule.target === "none" ? null : rule.target;
  if (/spagn|españ|espan/.test(t)) return "spagnolo";
  if (/ingles|english/.test(t)) return "inglese";
  if (/\btesi\b|thesis/.test(t)) return "tesi";
  if (/smart ?switch/.test(t)) return "url:https://smartswitchapp.it";
  return null;
}
function openTarget(target) {
  if (!target) return false;
  const langs = S.data.plan?.languages || [];
  if (target === "spagnolo") {
    if ((S.data.privateCourses || []).some((c) => c.id === "spagnolo")) ACTIONS.openPrivate({ dataset: { id: "spagnolo" } });
    else if (langs.some((l) => l.code === "es")) ACTIONS.openLanguage({ dataset: { code: "es" } });
    else return false;
    return true;
  }
  if (target === "inglese") {
    const en = langs.find((l) => String(l.code).startsWith("en"));
    if (!en) return false;
    ACTIONS.openLanguage({ dataset: { code: en.code } });
    return true;
  }
  if (target === "tesi") {
    if (!S.data.plan?.study?.thesis) return false;
    openSheet("thesis");
    return true;
  }
  if (target.startsWith("course:")) {
    ACTIONS.openCourse({ dataset: { id: target.slice(7) } });
    return true;
  }
  if (target.startsWith("url:")) {
    // su iPhone un'altra pagina si apre sopra l'app; con "Fine" si torna qui
    location.href = target.slice(4);
    return true;
  }
  return false; // "palestra" e il resto: modalità attività normale
}
window.activityTarget = activityTarget;
window.openTarget = openTarget;

Object.assign(ACTIONS, {
  pickVoice: async (el) => {
    await act("settings", { settings: { voice: el.dataset.v } });
    toast("Voce cambiata: " + el.dataset.v);
  },
  tryVoice: async (el) => {
    const v = el.dataset.v;
    unlockAudio();
    try {
      const res = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + S.token }, body: JSON.stringify({ text: "Ciao Simone, sono il tuo coach. Oggi si lavora sul serio.".replace("Simone", S.data?.profile?.name || "").replace("Ciao ,", "Ciao,"), voice: v }) });
      if (!res.ok) throw new Error();
      const a = new Audio(URL.createObjectURL(await res.blob()));
      await a.play();
    } catch {
      toast("Non riesco a farti sentire la voce adesso");
    }
  },
  openCosts: async () => {
    openSheet("costs", {});
    try {
      const r = await api("/api/action", { method: "POST", body: { type: "usage", noState: true } });
      if (S.sheet?.name === "costs") openSheet("costs", { data: r.result });
    } catch (e) {
      toast(e.message);
    }
  },
  startCall: () => {
    if (!window.CoachCall) return toast("La chiamata si sta caricando, riprova tra un attimo");
    closeSheet();
    window.CoachCall.start();
  },
  // ----- Proposte -----
  changeProposal(el) {
    const p = S.data.pending.find((x) => x.id === el.dataset.id);
    openSheet("chat");
    const t = $("#cmp-sheet");
    if (t && p) {
      t.value = `Sulla tua proposta ("${p.summary}"): `;
      t.focus();
      t.dispatchEvent(new Event("input", { bubbles: true }));
    }
  },

  noop() {},
  async resetAccount() {
    if (!confirmLight("Sicuro? Cancello tutto (routine, missioni, corsi, memoria del coach, chat, statistiche) e ricominci dalle domande iniziali. Non si può annullare.")) return;
    try {
      await act("account.reset", { confirm: "RICOMINCIA" });
      S.obAnswers = { nome: S.data?.profile?.name || "" };
      S.obIndex = 0;
      store.set("cl_ob_answers", S.obAnswers);
      store.set("cl_ob_index", 0);
      closeSheet();
      S.tab = "oggi";
      window.scrollTo(0, 0);
      render();
      toast("Si riparte da zero");
    } catch (e) {
      toast(e.message);
    }
  },
  hideStrip: () => hideStrip(),
  openStripChat() {
    hideStrip();
    openSheet("chat");
  },
  chatQuick(el) {
    const k = el.dataset.k;
    closeSheet();
    if (k === "log") ACTIONS.quickLog({ dataset: {} });
    else if (k === "task") ACTIONS.openSheet({ dataset: { sheet: "taskForm" } });
    else if (k === "dayoff") ACTIONS.dayOff({ dataset: { on: S.data.dayOff ? "0" : "1" } });
    else if (k === "craving") ACTIONS.craving();
  },
  openMission(el) {
    openSheet("mission", { m: el.dataset.m });
  },
  openLanguage(el) {
    S.learnLang = el.dataset.code;
    openSheet("language", { code: el.dataset.code });
    autoLoadWord();
  },
  openPrivate(el) {
    location.href = "/corso/" + encodeURIComponent(el.dataset.id) + "?t=" + encodeURIComponent(S.token);
  },
  openLink(el) {
    window.open(el.dataset.url, "_blank", "noopener");
  },

  // ----- Missioni -----
  openMissionForm() {
    S.draft = { title: "", kind: "esame", deadline: "", details: "" };
    openSheet("missionForm");
  },
  async saveMission() {
    const m = S.draft;
    if (!m.title?.trim()) return toast("Scrivi cosa vuoi ottenere");
    setBusy("mission", true);
    try {
      await grow("mission.create", { title: m.title, missionKind: m.kind, deadline: m.deadline, details: m.details });
      closeSheet();
      S.tab = "missioni";
      render();
      toast("Missione creata: il coach sta calcolando le tappe");
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy("mission", false);
    }
  },
  async missionStep(el) {
    const r = await act("mission.step", { missionId: el.dataset.m, stepId: el.dataset.s, done: el.dataset.done ? true : undefined });
    if (r.result?.missionDone) toast("Missione compiuta. +100 punti");
    else if (r.result?.done) toast("Tappa fatta. +10");
  },
  async missionReplan(el) {
    try {
      await grow("mission.replan", { missionId: el.dataset.m });
      toast("Ricalcolo le tappe da oggi…");
    } catch (e) {
      toast(e.message);
    }
  },
  toggleMission(el) {
    S.openMission = S.openMission === el.dataset.m ? null : el.dataset.m;
    render();
  },
  askMission(el) {
    const m = S.data.plan.missions.find((x) => x.id === el.dataset.m);
    openSheet("chat");
    sendChat(`Parliamo della missione "${m?.title}": a che punto sono e cosa faccio questa settimana?`);
  },
  async missionDelete(el) {
    if (!confirmLight("Eliminare questa missione e tutte le sue tappe?")) return;
    await act("mission.delete", { missionId: el.dataset.m });
  },

  // ----- Corsi -----
  openCourseForm() {
    S.draft = { mode: "upload", title: "", goal: "", examDate: "", url: "", text: "", files: [] };
    openSheet("courseForm");
  },
  async saveCourse() {
    const c = S.draft;
    if (!c.text || c.text.length < 300) return toast("Scegli prima i file da studiare");
    setBusy("course", true);
    try {
      await grow("course.create", { title: c.title, goal: c.goal, examDate: c.examDate, text: c.text });
      closeSheet();
      toast("Sto preparando il corso: ti avviso quando è pronto");
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy("course", false);
    }
  },
  async saveCourseLink() {
    const c = S.draft;
    try {
      await grow("course.link", { title: c.title, url: c.url });
      closeSheet();
      toast("Corso aggiunto");
    } catch (e) {
      toast(e.message);
    }
  },
  async courseDelete(el) {
    if (!confirmLight("Eliminare questo corso?")) return;
    await grow("course.delete", { courseId: el.dataset.id });
    closeSheet();
  },
  async courseRetry(el) {
    await grow("course.retry", { courseId: el.dataset.id });
  },
  openCourse(el) {
    openSheet("course", { id: el.dataset.id });
  },
  openUnit(el) {
    openSheet("unit", { id: el.dataset.id, u: el.dataset.u });
    if (S.sheet) S.sheet.resetScroll = true;
  },
  lockedUnit() {
    toast("Prima supera l'unità precedente con almeno il 60%");
  },
  startUnitQuiz(el) {
    const c = S.data.courses.find((x) => x.id === el.dataset.id);
    const u = c.units.find((x) => x.id === el.dataset.u);
    openSheet("cquiz", { id: c.id, u: u.id, qs: shuffle(u.questions).slice(0, 10), i: 0, score: 0, wrong: [] });
  },
  startExam(el) {
    const c = S.data.courses.find((x) => x.id === el.dataset.id);
    const all = c.units.flatMap((u) => u.questions || []);
    if (all.length < 5) return toast("Servono più domande: aspetta che il corso sia pronto");
    openSheet("cquiz", { id: c.id, u: null, qs: shuffle(all).slice(0, 30), i: 0, score: 0, wrong: [] });
  },
  cquizAnswer(el) {
    const pr = S.sheet.props;
    const q = pr.qs[pr.i];
    pr.answer = Number(el.dataset.k);
    if (pr.answer === Number(q.answer)) pr.score++;
    else pr.wrong.push(`${q.q} → ${q.options[q.answer]}`);
    renderSheet();
  },
  async cquizNext() {
    const pr = S.sheet.props;
    pr.i++;
    pr.answer = undefined;
    renderSheet();
    if (pr.i >= pr.qs.length) {
      try {
        await grow("course.result", { courseId: pr.id, unitId: pr.u, score: pr.score, total: pr.qs.length, wrong: pr.wrong });
      } catch (e) {
        toast(e.message);
      }
    }
  },
  askUnit(el) {
    const c = S.data.courses.find((x) => x.id === el.dataset.id);
    const u = c?.units.find((x) => x.id === el.dataset.u);
    openSheet("chat");
    sendChat(`Spiegami in modo semplice l'unità "${u?.title}" del corso "${c?.title}", con un esempio. Punti: ${(u?.summary || []).join("; ")}`);
  },

  // ----- Lingue -----
  async loadPath(el) {
    if (el?.dataset?.refresh && !confirmLight("Rifare il percorso da capo? Le lezioni fatte si azzerano.")) return;
    setBusy("path", true);
    try {
      await learnApi("path", { refresh: !!el?.dataset?.refresh });
      if (S.sheet?.name === "pathList") renderSheet();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy("path", false);
    }
  },
  async openLesson(el) {
    const n = Number(el.dataset.n);
    openSheet("lesson", { n });
    if (S.sheet) S.sheet.resetScroll = true;
    if (!S.data.learn?.[S.learnLang]?.lessons?.[n]?.content) {
      try {
        await learnApi("lesson", { n });
      } catch (e) {
        toast(e.message);
        closeSheet();
      }
    }
  },
  lessonQuiz() {
    Object.assign(S.sheet.props, { quiz: true, qi: 0, score: 0, answer: undefined });
    renderSheet();
    requestAnimationFrame(() => {
      const sh = $(".sheet");
      if (sh) sh.scrollTop = sh.scrollHeight;
    });
  },
  lessonAnswer(el) {
    const pr = S.sheet.props;
    const q = S.data.learn[S.learnLang].lessons[pr.n].content.quiz[pr.qi];
    pr.answer = Number(el.dataset.k);
    if (pr.answer === Number(q.answer)) pr.score++;
    renderSheet();
  },
  async lessonNext() {
    const pr = S.sheet.props;
    pr.qi++;
    pr.answer = undefined;
    const total = S.data.learn[S.learnLang].lessons[pr.n].content.quiz.length;
    renderSheet();
    if (pr.qi >= total) await learnApi("lessonResult", { n: pr.n, score: pr.score, total }).catch((e) => toast(e.message));
  },
  async openRoleplay(el) {
    openSheet("roleplay", { id: el.dataset.id });
    const rp = S.data.learn?.[S.learnLang]?.roleplay;
    if (!rp || rp.scenarioId !== el.dataset.id || !rp.turns?.length) await rpTurn("", { reset: true });
  },
  async rpRestart(el) {
    await rpTurn("", { reset: true });
  },
  async rpSend() {
    const t = $("#rp-input");
    const text = t?.value.trim();
    if (!text) return;
    t.value = "";
    await rpTurn(text);
  },
  rpMic: () => RP.toggle(),
  rpHint() {
    S.sheet.props.hint = true;
    renderSheet();
  },
  rpShowIt(el) {
    const pr = S.sheet.props;
    pr.showIt = { ...(pr.showIt || {}), [el.dataset.i]: true };
    renderSheet();
  },

  // ----- Corpo -----
  openBodyForm() {
    const b = S.data.plan.body;
    S.draft = b ? clone(b) : { goal: "massa", phase: "completa", daysPerWeek: 4, focus: "", limitation: "", limitationUntil: "" };
    openSheet("bodyForm");
  },
  async saveBody() {
    setBusy("body", true);
    try {
      // prima salva subito, poi prepara le schede con calma
      await grow("body.save", { body: S.draft, workouts: false });
      closeSheet();
      toast("Salvato. Preparo le schede…");
    } catch (e) {
      toast(e.message);
      return;
    } finally {
      setBusy("body", false);
    }
    ACTIONS.bodyWorkouts();
  },
  async bodyPhase(el) {
    const phase = el.dataset.phase;
    if (phase === S.data.plan.body?.phase) return;
    if (!confirmLight(`Passare a: ${PHASE_LABEL[phase]}? Preparo le schede nuove per questa fase.`)) return;
    await act("body.phase", { phase });
    await ACTIONS.bodyWorkouts();
  },
  async bodyWorkouts() {
    if (S.data.plan.body?.building) return;
    try {
      await grow("body.workouts");
    } catch (e) {
      toast(e.message);
    }
  },
  async addProtein(el) {
    await act("log", { entries: [{ type: "proteine", value: Number(el.dataset.g), unit: "g" }] });
    toast(`+${el.dataset.g} g di proteine`);
  },

  // ----- Moduli -----
  openModules() {
    S.draft = clone(S.data.plan.modules || {});
    openSheet("modules");
  },
  toggleModule(el) {
    S.draft[el.dataset.k] = S.draft[el.dataset.k] === false;
    renderSheet();
  },
  async saveModules() {
    await act("planSection", { section: "modules", data: S.draft });
    if (!visibleTabs().some((t) => t.id === S.tab) && !["tu", "agenda"].includes(S.tab)) S.tab = "oggi";
    closeSheet();
    toast("Moduli aggiornati");
  },
});

// Invio con Invio nelle conversazioni in lingua
document.addEventListener("keydown", (e) => {
  if (e.target.id === "rp-input" && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    ACTIONS.rpSend();
  }
});
