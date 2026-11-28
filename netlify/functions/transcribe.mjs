// Trasforma un messaggio vocale in testo con Gemini (tramite Netlify AI Gateway).
import { googleClient } from "../lib/llm.mjs";
import { userFrom } from "../lib/auth.mjs";
import { json, fail, env } from "../lib/http.mjs";
import { recordUsage, usageFromResponse } from "../lib/usage.mjs";

const PROMPT =
  "Trascrivi parola per parola questo messaggio vocale. La lingua è l'italiano (a volte con parole inglesi o spagnole). " +
  "Scrivi SOLO le parole che senti davvero: non inventare, non completare frasi, non riassumere, non aggiungere niente. " +
  "Se una parola non si capisce scrivi [?]. Se non c'è voce restituisci una stringa vuota. Restituisci solo il testo, senza virgolette.";

// Tipi audio da provare: quello originale e un'alternativa compatibile.
function mimeCandidates(type) {
  const t = (type || "").split(";")[0].trim().toLowerCase();
  if (t.includes("mp4") || t.includes("m4a") || t.includes("aac")) return ["audio/mp4", "audio/aac"];
  if (t.includes("webm")) return ["audio/webm", "audio/ogg"];
  if (t.includes("ogg")) return ["audio/ogg"];
  if (t.includes("wav")) return ["audio/wav"];
  if (t.includes("mpeg") || t.includes("mp3")) return ["audio/mp3"];
  return [t || "audio/webm"];
}

export default async (req) => {
  if (req.method !== "POST") return fail("Metodo non permesso", 405);
  const uid = await userFrom(req);
  if (!uid) return fail("Non autenticato", 401);
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length < 1000) return fail("Audio troppo corto", 400);
  if (buf.length > 8_000_000) return fail("Audio troppo lungo (max ~3 minuti)", 400);
  const data = buf.toString("base64");
  // Nella pratica di lingua il messaggio è nella lingua che si studia
  const lang = new URL(req.url).searchParams.get("lang");
  const prompt = lang && lang !== "it"
    ? `Trascrivi esattamente questo messaggio vocale. È uno studente italiano che parla in lingua straniera (codice ${lang}) per esercitarsi: scrivi le parole così come le dice, senza correggere gli errori. Restituisci SOLO il testo trascritto. Se non si sente niente, restituisci una stringa vuota.`
    : PROMPT;
  const ai = googleClient();
  // Google ritira i modelli vecchi per gli account nuovi: provo il più recente e poi le alternative
  const models = [...new Set([process.env.TRANSCRIBE_MODEL, "gemini-3.8-flash", "gemini-3.1-flash", "gemini-2.5-flash"].filter(Boolean))];
  for (const model of models) {
    for (const mimeType of mimeCandidates(req.headers.get("content-type"))) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ inlineData: { mimeType, data } }, { text: prompt }] }],
          config: { temperature: 0, ...(model.startsWith("gemini-3") ? { thinkingConfig: { thinkingLevel: "low" } } : {}) },
        });
        { const u = usageFromResponse(res); await recordUsage("chat", u.inTok, u.outTok, { label: "transcribe" }); }
        const text = (res.text || "").trim().replace(/^["“]|["”]$/g, "");
        console.log("transcribe ok", model, mimeType, buf.length + " byte", text.length + " caratteri");
        return json({ text });
      } catch (e) {
        console.error("transcribe error", model, mimeType, e?.status, String(e?.message || "").slice(0, 200));
        if (e?.status === 404) break; // modello non disponibile: passo al prossimo
      }
    }
  }
  return fail("Non sono riuscito a capire l'audio, riprova o scrivi.", 500);
};

export const config = { path: "/api/transcribe", method: ["POST"] };
