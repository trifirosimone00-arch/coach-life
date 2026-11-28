// Il prof dei corsi personali: risponde alle domande dello studente con l'AI del coach.
import { userFrom } from "../lib/auth.mjs";
import { json, fail, body } from "../lib/http.mjs";
import { llmClient, modelChat } from "../lib/llm.mjs";

export default async (req) => {
  if (req.method !== "POST") return fail("Metodo non permesso", 405);
  const uid = await userFrom(req);
  if (!uid) return fail("Non autenticato", 401);
  const b = await body(req);
  const turns = (Array.isArray(b.turns) ? b.turns : [])
    .slice(-12)
    .map((t) => ({ role: t.role === "assistant" ? "assistant" : "user", content: String(t.content || "").slice(0, 12000) }))
    .filter((t) => t.content);
  while (turns.length && turns[0].role !== "user") turns.shift();
  if (!turns.length) return fail("Domanda vuota");
  try {
    const res = await llmClient().messages.create({
      model: modelChat(),
      max_tokens: 1500,
      system: "Sei un professore paziente e chiaro. Rispondi in italiano, in modo semplice e breve, con esempi pratici.",
      messages: turns,
    });
    const text = res.content.filter((x) => x.type === "text").map((x) => x.text).join("").trim();
    return json({ text: text || "Non ho capito la domanda, me la rifai?" });
  } catch (e) {
    console.error("prof error", e?.status, e?.message);
    return fail("Il prof non risponde", e?.status === 429 ? 429 : 500);
  }
};

export const config = { path: "/api/prof", method: ["POST"] };
