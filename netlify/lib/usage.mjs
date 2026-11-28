// Stima di quanto si spende con Gemini: sommo i "token" che Google dice di aver usato e li converto con i prezzi pubblici.
// È una stima (la cifra esatta è nella pagina pagamenti di Google). Vale per tutto il progetto, cioè la bolletta Google.
import { update, getJSON, K } from "./db.mjs";
import { env } from "./http.mjs";

// prezzi in dollari per 1 milione di token: [prima del 2027, dal 2027]
const PRICES = {
  chat: { in: [0.75, 1.5], out: [3.75, 7.5] }, // gemini-3.8-flash (testo e audio in ingresso)
  tts: { in: [0.5, 1.0], out: [9.0, 18.0] }, // gemini-3.8-flash-tts
  liveText: { in: [0.75, 0.75], out: [4.5, 4.5] }, // gemini-3.8-live
  liveAudio: { in: [3.0, 3.0], out: [12.0, 12.0] },
};
const month = () => new Date().toISOString().slice(0, 7);
const era = () => (new Date().toISOString() >= "2027-01-01" ? 1 : 0);
export const usdToEur = () => Number(env("USD_EUR", "0.9")) || 0.9;

export function costOf(kind, inTok = 0, outTok = 0) {
  const p = PRICES[kind] || PRICES.chat;
  return (inTok * p.in[era()] + outTok * p.out[era()]) / 1e6;
}

export async function recordUsage(kind, inTok = 0, outTok = 0, extra = {}) {
  inTok = Math.max(0, Math.round(Number(inTok) || 0));
  outTok = Math.max(0, Math.round(Number(outTok) || 0));
  if (!inTok && !outTok && !extra.usd) return;
  const usd = extra.usd ?? costOf(kind, inTok, outTok);
  try {
    await update(K.usage(month()), {}, (u) => {
      const k = extra.label || kind;
      const r = (u[k] ||= { calls: 0, in: 0, out: 0, usd: 0 });
      r.calls += 1;
      r.in += inTok;
      r.out += outTok;
      r.usd = +(r.usd + usd).toFixed(6);
      u.totalUsd = +((u.totalUsd || 0) + usd).toFixed(6);
      u.updated = Date.now();
      return u;
    });
  } catch (e) {
    console.error("usage", e?.message);
  }
}

export function usageFromResponse(res) {
  const m = res?.usageMetadata || {};
  return { inTok: m.promptTokenCount || 0, outTok: (m.candidatesTokenCount || 0) + (m.thoughtsTokenCount || 0) };
}

const LABELS = { chat: "Coach scritto e lavori in background", tts: "Voce del coach (lettura)", transcribe: "Messaggi vocali (trascrizione)", live: "Chiamate dal vivo" };

export async function usageSummary(months = 3) {
  const out = [];
  const d = new Date();
  for (let i = 0; i < months; i++) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7);
    const u = await getJSON(K.usage(m), {});
    const parts = Object.entries(u)
      .filter(([k, v]) => v && typeof v === "object")
      .map(([k, v]) => ({ key: k, label: LABELS[k] || k, calls: v.calls, eur: +(v.usd * usdToEur()).toFixed(2), usd: +v.usd.toFixed(3) }))
      .sort((a, b) => b.usd - a.usd);
    out.push({ month: m, usd: +(u.totalUsd || 0).toFixed(3), eur: +((u.totalUsd || 0) * usdToEur()).toFixed(2), parts });
  }
  return { months: out, note: "Stima calcolata dai consumi che Google comunica e dai prezzi pubblici. Se il progetto Google è ancora senza carta, si usa la quota gratuita e la spesa reale è 0 €." };
}
