// Voce naturale del coach: testo → audio WAV con Gemini (tramite Netlify AI Gateway).
import { googleClient } from "../lib/llm.mjs";
import { userFrom } from "../lib/auth.mjs";
import { fail, body, env } from "../lib/http.mjs";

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
  const ai = googleClient();
  const voiceName = env("TTS_VOICE", it ? "Orus" : "Kore");
  const models = [...new Set([process.env.TTS_MODEL, "gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"].filter(Boolean))];
  for (const model of models) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
        },
      });
      const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!part) throw new Error("Nessun audio");
      const pcm = Buffer.from(part.inlineData.data, "base64");
      const m = String(part.inlineData.mimeType || "").match(/rate=(\d+)/);
      const out = wav(pcm, m ? Number(m[1]) : 24000);
      return new Response(out, { headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
    } catch (e) {
      console.error("tts error", model, e?.status, String(e?.message || "").slice(0, 200));
      if (e?.status && e.status !== 404 && e.status !== 400) break;
    }
  }
  return fail("Voce non disponibile", 502);
};

export const config = { path: "/api/tts", method: ["POST"] };
