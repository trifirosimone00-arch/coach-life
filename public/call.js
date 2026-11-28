// Chiamata dal vivo con il coach: il telefono parla direttamente con Gemini Live.
// Gemini ascolta la voce vera (niente trascrizione prima), risponde a voce e può essere interrotto.
// Gli strumenti del coach (agenda, routine, registrazioni...) girano sul nostro server.
import { GoogleGenAI, Modality } from "https://esm.sh/@google/genai@1";

const IN_RATE = 16000;
const OUT_RATE = 24000;

const WORKLET = `
class Mic extends AudioWorkletProcessor {
  constructor(o) { super(); this.ratio = sampleRate / ${IN_RATE}; this.acc = 0; this.sum = 0; this.n = 0; this.buf = new Int16Array(1600); this.len = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.sum += ch[i]; this.n++; this.acc += 1;
      if (this.acc >= this.ratio) {
        this.acc -= this.ratio;
        const v = Math.max(-1, Math.min(1, this.sum / this.n));
        this.sum = 0; this.n = 0;
        this.buf[this.len++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        if (this.len === this.buf.length) { this.port.postMessage(this.buf.slice(0).buffer); this.len = 0; }
      }
    }
    return true;
  }
}
registerProcessor("cl-mic", Mic);`;

function b64FromBuf(buf) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function bufFromB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}
const logRemote = (msg) => api("/api/live", { method: "POST", body: { action: "log", msg } }).catch(() => {});

const Call = {
  on: false,
  session: null,
  ctxIn: null,
  ctxOut: null,
  stream: null,
  node: null,
  muted: false,
  playHead: 0,
  sources: new Set(),
  turns: [],
  curUser: "",
  curCoach: "",
  ready: false,
  changed: false,

  ui(status) {
    let el = document.getElementById("call");
    if (!el) {
      el = document.createElement("div");
      el.id = "call";
      el.innerHTML = `<div class="call-face"><img src="/mascot/coach-head.webp" alt="" draggable="false"></div>
        <div class="call-mid"><div class="call-row"><span class="call-status"></span><span class="call-time">0:00</span></div><div class="call-log"></div></div>
        <button class="call-btn" data-call="mute" aria-label="Microfono">${ic("mic")}</button><button class="call-btn end" data-call="end" aria-label="Chiudi la chiamata">${ic("x")}</button>`;
      document.body.appendChild(el);
      el.addEventListener("click", (e) => {
        const b = e.target.closest("[data-call]");
        if (!b) return;
        if (b.dataset.call === "end") this.end();
        if (b.dataset.call === "mute") {
          this.muted = !this.muted;
          b.classList.toggle("off", this.muted);
          this.ui(this.muted ? "Microfono spento" : "Ti ascolto…");
        }
      });
    }
    if (status !== undefined) el.querySelector(".call-status").textContent = status;
    return el;
  },
  showLine() {
    const el = this.ui();
    let last = null;
    if (this.curCoach) last = { role: "coach", text: this.curCoach };
    else if (this.curUser) last = { role: "user", text: this.curUser };
    else last = this.turns[this.turns.length - 1];
    el.querySelector(".call-log").innerHTML = last ? `<span class="${last.role === "user" ? "me" : "coach"}">${last.role === "user" ? "Tu: " : ""}${esc(last.text.slice(-140))}</span>` : "";
  },
  speaking(on) {
    const el = this.ui();
    el.classList.toggle("talking", on);
    if (!this.muted) this.ui(on ? "Parla il coach · puoi interromperlo" : "Ti ascolto…");
  },

  async start() {
    if (this.on) return;
    this.on = true;
    this.turns = [];
    this.curUser = this.curCoach = "";
    this.changed = false;
    this.muted = false;
    this.usage = { inSec: 0, outSec: 0, turns: 0, sysChars: 0 };
    stopSpeaking?.();
    const el = this.ui("Chiamo il coach…");
    el.classList.add("open");
    document.body.classList.add("in-call");
    try {
      // Audio: va creato dentro il tocco, altrimenti iPhone lo blocca
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctxOut = new AC({ sampleRate: OUT_RATE });
      this.ctxIn = new AC();
      await Promise.all([this.ctxOut.resume(), this.ctxIn.resume()]);
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (e) {
      toast("Permetti l'uso del microfono per chiamare il coach");
      return this.end(false);
    }
    let cfg;
    try {
      cfg = await api("/api/live", { method: "POST", body: { action: "token" } });
    } catch (e) {
      toast(e.message || "La chiamata non è partita");
      return this.end(false);
    }
    if (!this.on) return;
    this.usage.sysChars = (cfg.system || "").length;
    const ai = new GoogleGenAI({ apiKey: cfg.token, httpOptions: { apiVersion: "v1alpha" } });
    const base = {
      responseModalities: [Modality.AUDIO],
      systemInstruction: cfg.system,
      tools: cfg.tools,
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      contextWindowCompression: { slidingWindow: {} },
    };
    const variants = [];
    for (const model of cfg.models) {
      variants.push({ model, config: { ...base, speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voice } } } } });
      variants.push({ model, config: base });
      variants.push({ model, config: { ...base, tools: cfg.tools.filter((t) => !t.googleSearch) } });
    }
    // ultima spiaggia: solo conversazione, senza strumenti
    variants.push({ model: cfg.models[0], config: { ...base, tools: [] } });
    let lastErr = "";
    for (const v of variants) {
      if (!this.on) return;
      try {
        await this.connect(ai, v);
        logRemote(`connesso ${v.model} voce=${!!v.config.speechConfig} ricerca=${v.config.tools.some((t) => t.googleSearch)} strumenti=${v.config.tools.length}`);
        break;
      } catch (e) {
        lastErr = String(e?.message || e);
        logRemote(`tentativo fallito ${v.model}: ${lastErr}`);
        this.session = null;
      }
    }
    if (!this.session) {
      toast("Il coach non risponde al telefono, riprova tra poco");
      return this.end(false);
    }
    this.startMic();
    this.startedAt = Date.now();
    this.timer = setInterval(() => {
      const s = Math.floor((Date.now() - this.startedAt) / 1000);
      const t = this.ui().querySelector(".call-time");
      if (t) t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    }, 1000);
    // Il coach saluta per primo
    this.session.sendClientContent({ turns: [{ role: "user", parts: [{ text: "(La persona ti ha appena chiamato. Salutala.)" }] }], turnComplete: true });
    this.ui("Ti ascolto…");
  },

  connect(ai, v) {
    return new Promise(async (resolve, reject) => {
      let settled = false;
      const done = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(to);
        err ? reject(err) : resolve();
      };
      const to = setTimeout(() => {
        try {
          sess?.close();
        } catch {}
        done(new Error("timeout"));
      }, 10000);
      let sess;
      try {
        sess = await ai.live.connect({
          model: v.model,
          config: v.config,
          callbacks: {
            onopen: () => {},
            onmessage: (m) => {
              if (m.setupComplete) {
                this.session = sess;
                done();
              }
              this.onMessage(m);
            },
            onerror: (e) => done(new Error(e?.message || "errore di rete")),
            onclose: (e) => {
              if (!settled) return done(new Error(`chiuso ${e?.code || ""} ${e?.reason || ""}`.trim()));
              if (this.on && this.session === sess) {
                logRemote(`chiamata chiusa ${e?.code || ""} ${e?.reason || ""}`);
                toast(e?.reason ? "Chiamata chiusa: " + e.reason.slice(0, 80) : "Chiamata terminata");
                this.end();
              }
            },
          },
        });
        // Alcune versioni non mandano setupComplete: se resta aperta per 3 s la considero buona
        setTimeout(() => {
          if (!settled && sess) {
            this.session = sess;
            done();
          }
        }, 3000);
      } catch (e) {
        done(e);
      }
    });
  },

  async startMic() {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    await this.ctxIn.audioWorklet.addModule(url);
    const src = this.ctxIn.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctxIn, "cl-mic");
    this.node.port.onmessage = (e) => {
      if (!this.session || this.muted) return;
      try {
        this.session.sendRealtimeInput({ audio: { data: b64FromBuf(e.data), mimeType: `audio/pcm;rate=${IN_RATE}` } });
        this.usage.inSec += e.data.byteLength / 2 / IN_RATE;
      } catch {}
    };
    src.connect(this.node);
    // il nodo deve arrivare a una destinazione per funzionare; lo collego a volume zero
    const mute = this.ctxIn.createGain();
    mute.gain.value = 0;
    this.node.connect(mute).connect(this.ctxIn.destination);
  },

  play(b64) {
    const pcm = new Int16Array(bufFromB64(b64));
    if (!pcm.length) return;
    const buf = this.ctxOut.createBuffer(1, pcm.length, OUT_RATE);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 0x8000;
    const src = this.ctxOut.createBufferSource();
    src.buffer = buf;
    src.connect(this.ctxOut.destination);
    const now = this.ctxOut.currentTime;
    this.playHead = Math.max(this.playHead, now + 0.05);
    src.start(this.playHead);
    this.playHead += buf.duration;
    this.usage.outSec += buf.duration;
    this.sources.add(src);
    this.speaking(true);
    src.onended = () => {
      this.sources.delete(src);
      if (!this.sources.size) this.speaking(false);
    };
  },
  stopPlayback() {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {}
    }
    this.sources.clear();
    this.playHead = 0;
    this.speaking(false);
  },
  flushTurn() {
    if (this.curUser.trim()) this.turns.push({ role: "user", text: this.curUser.trim() });
    if (this.curCoach.trim()) this.turns.push({ role: "coach", text: this.curCoach.trim() });
    this.curUser = this.curCoach = "";
  },

  async onMessage(m) {
    const sc = m.serverContent;
    if (sc) {
      if (sc.interrupted) this.stopPlayback();
      if (sc.inputTranscription?.text) {
        if (this.curCoach) this.flushTurn();
        this.curUser += sc.inputTranscription.text;
        this.showLine();
      }
      if (sc.outputTranscription?.text) {
        if (this.curUser && !this.curCoach) {
          this.turns.push({ role: "user", text: this.curUser.trim() });
          this.curUser = "";
        }
        this.curCoach += sc.outputTranscription.text;
        this.showLine();
      }
      for (const p of sc.modelTurn?.parts || []) if (p.inlineData?.data) this.play(p.inlineData.data);
      if (sc.turnComplete) {
        this.usage.turns += 1;
        this.flushTurn();
        this.showLine();
      }
    }
    if (m.toolCall?.functionCalls?.length) {
      this.ui("Ci penso…");
      const functionResponses = [];
      let hangUp = false;
      for (const fc of m.toolCall.functionCalls) {
        let response;
        if (fc.name === "end_call") {
          hangUp = true;
          functionResponses.push({ id: fc.id, name: fc.name, response: { ok: true } });
          continue;
        }
        try {
          const r = await api("/api/live", { method: "POST", body: { action: "tool", name: fc.name, args: fc.args || {}, viewDate: S.agendaDate } });
          response = r.result && typeof r.result === "object" && !Array.isArray(r.result) ? r.result : { result: r.result };
          if (r.state) {
            setData(r.state);
            this.changed = true;
          }
        } catch (e) {
          response = { error: e.message || "errore" };
        }
        functionResponses.push({ id: fc.id, name: fc.name, response });
      }
      try {
        this.session?.sendToolResponse({ functionResponses });
      } catch {}
      if (hangUp) {
        // lascio finire il saluto, poi chiudo (massimo 6 secondi)
        const t0 = Date.now();
        const wait = () => {
          if (!this.on) return;
          if ((this.sources.size || this.playHead > (this.ctxOut?.currentTime || 0)) && Date.now() - t0 < 6000) return setTimeout(wait, 300);
          this.end();
        };
        setTimeout(wait, 800);
        return;
      }
      if (!this.muted) this.ui("Ti ascolto…");
    }
    if (m.goAway) logRemote("goAway " + JSON.stringify(m.goAway).slice(0, 100));
  },

  async end(save = true) {
    if (!this.on) return;
    this.on = false;
    clearInterval(this.timer);
    const sess = this.session;
    this.session = null;
    try {
      sess?.close();
    } catch {}
    this.stopPlayback();
    try {
      this.node?.disconnect();
    } catch {}
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctxIn?.close().catch(() => {});
    this.ctxOut?.close().catch(() => {});
    this.stream = this.node = this.ctxIn = this.ctxOut = null;
    const el = document.getElementById("call");
    el?.classList.remove("open", "talking");
    document.body.classList.remove("in-call");
    this.flushTurn();
    if (save && (this.turns.length || this.usage?.inSec)) {
      try {
        const r = await api("/api/live", { method: "POST", body: { action: "save", turns: this.turns, usage: this.usage, viewDate: S.agendaDate } });
        if (r.state) setData(r.state);
      } catch {}
    }
    if (this.changed) toast("App aggiornata dalla chiamata");
  },
};

window.CoachCall = Call;
