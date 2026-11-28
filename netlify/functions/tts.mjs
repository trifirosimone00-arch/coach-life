// Voce naturale del coach: testo → audio WAV con Gemini (tramite Netlify AI Gateway).
import { userFrom } from "../lib/auth.mjs";
import { getJSON, K } from "../lib/db.mjs";
import { fail, body, env } from "../lib/http.mjs";
import { recordUsage, usageFromResponse } from "../lib/usage.mjs";

// Gemini restituisce PCM 16 bit mono a 24 kHz: gli serve un'intestazione WAV.
function wav(pcm, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export default async (req) => {
  if (req.method !== "POST") return fail("Metodo non permesso", 405);
  const uid = await userFrom(req);
  if (!uid) return fail("Non autenticato", 401);
  const b = await body(req);
  const text = String(b.text || "").trim().slice(0, 1200);
  if (!text) return fail("Testo vuoto");
  const it = !b.lang || String(b.lang).startsWith("it");
  const prompt = it ? `Leggi in italiano, con voce calda ma decisa da allenatore personale, ritmo naturale: ${text}` : `Read clearly and slowly, with a friendly natural voice, for a language learner: ${text}`;
  const key = env("COACH_GEMINI_KEY") || env("GEMINI_API_KEY");
  if (!key) return fail("Voce non disponibile", 502);
  // voce scelta dalla persona (o quella da provare nelle impostazioni)
  const profile = await getJSON(K.profile(uid), {});
  const pick = /^[A-Za-z]{3,20}$/.test(String(b.voice || "")) ? b.voice : profile.settings?.voice;
  const voice = pick || env("TTS_VOICE", it ? "Orus" : "Kore");
  const models = [...new Set([process.env.TTS_MODEL, "gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-3.1-flash-tts-preview"].filter(Boolean))];
  // I modelli nuovi vogliono voiceConfig.voice, quelli vecchi prebuiltVoiceConfig: provo entrambi.
  const voiceConfigs = [{ voice }, { prebuiltVoiceConfig: { voiceName: voice } }];
  for (const model of models) {
    for (const voiceConfig of voiceConfigs) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig } },
          }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) {
          console.error("tts error", model, Object.keys(voiceConfig)[0], r.status, String(j?.error?.message || "").slice(0, 200));
          if (r.status === 404) break; // modello non disponibile: passo al prossimo
          continue;
        }
        const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (!part) {
          console.error("tts senza audio", model);
          continue;
        }
        const raw = Buffer.from(part.inlineData.data, "base64");
        const mt = String(part.inlineData.mimeType || "").toLowerCase();
        const isWav = mt.includes("wav") || raw.subarray(0, 4).toString() === "RIFF";
        const m = mt.match(/rate=(\d+)/);
        const out = isWav ? raw : wav(raw, m ? Number(m[1]) : 24000);
        { const u = usageFromResponse(j); await recordUsage("tts", u.inTok || Math.ceil(text.length / 4), u.outTok || Math.round(((out.length - 44) / 48000) * 25)); }
        console.log("tts ok", model, out.length + " byte");
        return new Response(out, { headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
      } catch (e) {
        console.error("tts error", model, e?.message);
      }
    }
  }
  return fail("Voce non disponibile", 502);
};

export const config = { path: "/api/tts", method: ["POST"] };
