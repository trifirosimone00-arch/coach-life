// La giornata che si riorganizza: se un'attività salta, cerca un buco libero
// più tardi oggi (anche in versione corta) oppure la propone per domani.
import { getJSON, update, K, shortId } from "./db.mjs";
import { nowParts, toMin, addDays } from "./time.mjs";
import { itemsForDate, getDay, defaultPlan, defaultProfile, dayMin } from "./plan.mjs";

const hhmm = (m) => {
  const x = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};
const DAY_END = 23 * 60; // non si mette niente dopo le 23
const GAP = 10; // minuti di respiro tra un'attività e l'altra

// Tratti liberi tra "from" e la fine della giornata.
function freeSlots(items, from, skipId) {
  const busy = items
    .filter((i) => i.id !== skipId && i.kind !== "morning" && toMin(i.start) !== null)
    .map((i) => {
      const s = dayMin(i.start);
      const e = i.end ? dayMin(i.end) : s + 30;
      return [s - GAP, e + GAP];
    })
    .sort((a, b) => a[0] - b[0]);
  const slots = [];
  let cur = from;
  for (const [s, e] of busy) {
    if (e <= cur) continue;
    if (s > cur) slots.push([cur, Math.min(s, DAY_END)]);
    cur = Math.max(cur, e);
    if (cur >= DAY_END) break;
  }
  if (cur < DAY_END) slots.push([cur, DAY_END]);
  return slots.filter(([a, b]) => b - a >= 20);
}

// Calcola la proposta (senza salvarla).
export function computeReplan(items, item, nowMin, date) {
  const s = dayMin(item.start);
  const dur = Math.max(20, (item.end ? dayMin(item.end) : s + 30) - s);
  const from = Math.ceil((nowMin + 5) / 15) * 15;
  const slots = freeSlots(items, from, item.id);
  const full = slots.find(([a, b]) => b - a >= dur);
  if (full) {
    const start = full[0];
    return { kind: "today", date, moves: [{ itemId: item.id, title: item.title, start: hhmm(start), end: hhmm(start + dur) }], summary: `${item.title} è saltata. L'ho spostata alle ${hhmm(start)}–${hhmm(start + dur)}. Va bene?` };
  }
  const half = Math.max(30, Math.round(dur / 2 / 15) * 15);
  const short = slots.find(([a, b]) => b - a >= half);
  if (short && half < dur) {
    const start = short[0];
    return { kind: "today", date, moves: [{ itemId: item.id, title: item.title, start: hhmm(start), end: hhmm(start + half), short: true }], summary: `${item.title} è saltata e oggi non c'è spazio per farla tutta. Versione corta alle ${hhmm(start)}–${hhmm(start + half)}. Va bene?` };
  }
  const tomorrow = addDays(date, 1);
  return {
    kind: "today",
    date,
    moves: [],
    tasks: [{ title: item.title, date: tomorrow, start: item.start, end: item.end, category: item.category, notes: "Recupero di ieri", nag: true }],
    summary: `${item.title} è saltata e oggi non c'è più spazio. La recuperi domani alle ${item.start}. Va bene?`,
  };
}

// Crea la proposta di riorganizzazione per un'attività saltata o ignorata.
export async function replanForItem(uid, itemId, date) {
  const [profile, plan] = await Promise.all([getJSON(K.profile(uid), defaultProfile), getJSON(K.plan(uid), defaultPlan)]);
  const now = nowParts(profile.tz || "Europe/Rome");
  date = date || now.date;
  if (date !== now.date) return null;
  const day = await getDay(uid, date);
  const items = itemsForDate(plan, date, day);
  const item = items.find((i) => i.id === itemId);
  if (!item || item.kind === "morning" || item.kind === "checkin" || item.category === "sonno") return null;
  // le attività ancora aperte restano dove sono; solo quella saltata si sposta
  const open = items.filter((i) => i.id === itemId || !["done", "skipped"].includes(day.items[i.id]?.status));
  const nowMin = now.minutes < 240 ? now.minutes + 1440 : now.minutes;
  const prop = computeReplan(open, item, nowMin, date);
  const entry = { id: shortId("p"), ts: Date.now(), ops: [], reason: "replan", ...prop };
  await update(K.pending(uid), [], (list) => [entry, ...list.filter((p) => !(p.kind === "today" && p.moves?.[0]?.itemId === itemId))].slice(0, 10));
  return entry;
}
