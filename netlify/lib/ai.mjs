// Chiede al modello un contenuto strutturato tramite uno strumento (con ripiego sul JSON nel testo).
import { anthropic, MODEL_CHAT } from "./coach.mjs";

export async function generate(schemaName, schema, prompt, { model = MODEL_CHAT(), maxTokens = 4000, system } = {}) {
  const tools = [{ name: schemaName, description: "Restituisce il contenuto richiesto.", input_schema: schema }];
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await anthropic().messages.create({
        model,
        max_tokens: maxTokens,
        ...(system ? { system } : {}),
        tools,
        messages: [{ role: "user", content: `${prompt}\n\nRispondi SOLO chiamando lo strumento "${schemaName}".` }],
      });
      const u = res.content.find((b) => b.type === "tool_use" && b.name === schemaName);
      if (u) return u.input;
      const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      const m = text.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          return JSON.parse(m[0]);
        } catch {}
      }
    } catch (e) {
      lastErr = e;
      console.error("generate", schemaName, e?.status, e?.message);
    }
  }
  throw lastErr || new Error("Contenuto non generato, riprova");
}
