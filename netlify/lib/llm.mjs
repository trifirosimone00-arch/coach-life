// Il "cervello" del coach: Gemini (default se c'è la chiave) oppure Claude.
// Espone la stessa forma del client Anthropic (messages.create / messages.stream),
// così il resto del codice non cambia quando si cambia intelligenza.
import Anthropic from "@anthropic-ai/sdk";
import { recordUsage, usageFromResponse } from "./usage.mjs";
import { GoogleGenAI } from "@google/genai";
import { env } from "./http.mjs";

export function provider() {
  const p = (env("AI_PROVIDER", "") || "").toLowerCase();
  if (p === "claude" || p === "gemini") return p;
  return env("COACH_GEMINI_KEY") ? "gemini" : "claude";
}

export function modelChat() {
  return provider() === "gemini" ? env("GEMINI_MODEL", "gemini-3.8-flash") : env("COACH_MODEL", "claude-haiku-5-5");
}
export function modelSmart() {
  return provider() === "gemini" ? env("GEMINI_MODEL_SMART", env("GEMINI_MODEL", "gemini-3.8-flash")) : env("COACH_MODEL_SMART", "claude-sonnet-5-5");
}

// Client Google con la chiave del progetto Coach Life (direttamente da Google, non dal gateway di Netlify).
export function googleClient() {
  const key = env("COACH_GEMINI_KEY");
  if (key) return new GoogleGenAI({ apiKey: key, httpOptions: { baseUrl: "https://generativelanguage.googleapis.com" } });
  return new GoogleGenAI({});
}

// ---------- Conversione messaggi Anthropic → Gemini ----------
function toGeminiContents(messages) {
  const names = {}; // tool_use_id → nome dello strumento
  const gids = {}; // tool_use_id → id della chiamata di Gemini (se c'è)
  const contents = [];
  for (const m of messages) {
    const role = m.role === "assistant" ? "model" : "user";
    const blocks = typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content || [];
    const parts = [];
    for (const b of blocks) {
      if (b._raw) {
        parts.push(b._raw); // parte originale di Gemini (con la sua firma del ragionamento)
        if (b.type === "tool_use") {
          names[b.id] = b.name;
          if (b._raw.functionCall?.id) gids[b.id] = b._raw.functionCall.id;
        }
        continue;
      }
      if (b.type === "text" && b.text) parts.push({ text: b.text });
      else if (b.type === "tool_use") {
        names[b.id] = b.name;
        parts.push({ functionCall: { name: b.name, args: b.input || {} } });
      } else if (b.type === "tool_result") {
        let response;
        try {
          response = JSON.parse(typeof b.content === "string" ? b.content : JSON.stringify(b.content));
        } catch {
          response = { result: String(b.content) };
        }
        if (response === null || typeof response !== "object" || Array.isArray(response)) response = { result: response };
        parts.push({ functionResponse: { ...(gids[b.tool_use_id] ? { id: gids[b.tool_use_id] } : {}), name: names[b.tool_use_id] || "tool", response } });
      }
    }
    if (!parts.length) continue;
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push(...parts);
    else contents.push({ role, parts });
  }
  return contents;
}

function toGeminiTools(tools = []) {
  const decls = tools
    .filter((t) => t && t.name && t.input_schema)
    .map((t) => ({ name: t.name, description: t.description || "", parametersJsonSchema: t.input_schema }));
  return decls.length ? [{ functionDeclarations: decls }] : undefined;
}

let seq = 0;
async function geminiCreate(params) {
  const ai = googleClient();
  const tools = toGeminiTools(params.tools);
  // Gemini conta anche il "ragionamento" nei token di uscita: ragionamento basso
  // (più veloce, dentro i 30 secondi di Netlify) e un margine più ampio.
  const config = {
    ...(params.system ? { systemInstruction: params.system } : {}),
    ...(tools ? { tools } : {}),
    maxOutputTokens: Math.min(60000, Math.max(4096, (params.max_tokens || 4000) * 2)),
    thinkingConfig: { thinkingLevel: env("GEMINI_THINKING", "low") },
  };
  const req = { model: params.model, contents: toGeminiContents(params.messages), config };
  let res;
  try {
    res = await ai.models.generateContent(req);
  } catch (e) {
    // modello che non accetta il livello di ragionamento: riprova senza
    if (e?.status === 400 && /thinking/i.test(String(e?.message || ""))) {
      delete config.thinkingConfig;
      res = await ai.models.generateContent(req);
    } else throw e;
  }
  { const u = usageFromResponse(res); await recordUsage("chat", u.inTok, u.outTok); }
  const cand = res.candidates?.[0];
  const parts = cand?.content?.parts || [];
  const content = [];
  for (const p of parts) {
    if (p.thought) continue;
    if (p.functionCall) content.push({ type: "tool_use", id: "g" + Date.now().toString(36) + seq++, name: p.functionCall.name, input: p.functionCall.args || {}, _raw: p });
    else if (typeof p.text === "string" && p.text) content.push({ type: "text", text: p.text, _raw: p });
  }
  if (!content.length && cand?.finishReason === "MAX_TOKENS") content.push({ type: "text", text: "Scusa, mi sono perso nel ragionamento. Ripetimelo in breve?" });
  if (!content.length && cand?.finishReason && cand.finishReason !== "STOP") {
    const e = new Error("Gemini: risposta bloccata (" + cand.finishReason + ")");
    e.status = 502;
    throw e;
  }
  return {
    content,
    stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : cand?.finishReason === "MAX_TOKENS" ? "max_tokens" : "end_turn",
    usage: { input_tokens: res.usageMetadata?.promptTokenCount, output_tokens: res.usageMetadata?.candidatesTokenCount },
  };
}

export function llmClient() {
  if (provider() === "gemini") {
    return {
      messages: {
        create: (p) => geminiCreate(p),
        stream: (p) => ({ finalMessage: () => geminiCreate(p) }),
      },
    };
  }
  return new Anthropic({ maxRetries: 2 });
}
