// Chiamata vocale dal vivo con il coach (Gemini Live).
// token: crea un gettone temporaneo per collegare il telefono direttamente a Gemini (la chiave resta qui)
// tool: esegue uno strumento del coach (spostare appuntamenti, registrare, ecc.)
// save: salva in chat quello che vi siete detti
import { GoogleGenAI } from "@google/genai";
import { userFrom } from "../lib/auth.mjs";
import { json, fail, body, env } from "../lib/http.mjs";
import { liveSetup, liveTool, liveSave } from "../lib/coach.mjs";
import { snapshot } from "../lib/snapshot.mjs";

const MODELS = ["gemini-3.8-live", "gemini-3.1-flash-live-preview", "gemini-2.5-flash-native-audio-preview-12-2025"];

export default async (req) => {
  if (req.method !== "POST") return fail("Metodo non permesso", 405);
  const uid = await userFrom(req);
  if (!uid) return fail("Non autenticato", 401);
  const b = await body(req);
  try {
    if (b.action === "token") {
      const key = env("COACH_GEMINI_KEY") || env("GEMINI_API_KEY");
      if (!key) return fail("Chiave Gemini mancante", 500);
      const ai = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: "v1alpha", baseUrl: "https://generativelanguage.googleapis.com" } });
      const now = Date.now();
      const token = await ai.authTokens.create({
        config: {
          uses: 4,
          expireTime: new Date(now + 40 * 60 * 1000).toISOString(),
          newSessionExpireTime: new Date(now + 3 * 60 * 1000).toISOString(),
          httpOptions: { apiVersion: "v1alpha" },
        },
      });
      const setup = await liveSetup(uid);
      const models = [...new Set([process.env.LIVE_MODEL, ...MODELS].filter(Boolean))];
      return json({ token: token.name, models, system: setup.system, tools: setup.tools, voice: env("LIVE_VOICE", "Orus") });
    }
    if (b.action === "tool") {
      const r = await liveTool(uid, String(b.name || ""), b.args || {});
      const changed = r.effects.length > 0;
      return json({ result: r.error ? { error: r.error } : r.result ?? { ok: true }, state: changed ? await snapshot(uid, b.viewDate) : null });
    }
    if (b.action === "save") {
      await liveSave(uid, b.turns);
      return json({ ok: true, state: await snapshot(uid, b.viewDate) });
    }
    if (b.action === "log") {
      // diagnostica dal telefono (solo testo tecnico, niente audio)
      console.log("live client", String(b.msg || "").slice(0, 500));
      return json({ ok: true });
    }
    return fail("Azione sconosciuta");
  } catch (e) {
    console.error("live error", e?.status, String(e?.message || e).slice(0, 500));
    return fail("La chiamata non è partita, riprova.", 500);
  }
};

export const config = { path: "/api/live", method: ["POST"] };
