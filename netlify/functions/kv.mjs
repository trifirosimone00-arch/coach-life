// Progressi dei corsi personali salvati nell'account (al posto della memoria del telefono).
import { userFrom } from "../lib/auth.mjs";
import { getJSON, setJSON } from "../lib/db.mjs";
import { json, fail, body } from "../lib/http.mjs";

// spagnolo: progressi · spagnolo_backup: copia dei progressi vecchi · corso_spagnolo: versione aggiornata del corso (solo tua)
const KEYS = ["spagnolo", "spagnolo_backup", "corso_spagnolo"];
const key = (uid, k) => `users/${uid}/kv/${k}`;

export default async (req) => {
  const uid = await userFrom(req);
  if (!uid) return fail("Non autenticato", 401);
  if (req.method === "GET") {
    const k = new URL(req.url).searchParams.get("k");
    if (!KEYS.includes(k)) return fail("Chiave non valida");
    return json({ value: await getJSON(key(uid, k), null) });
  }
  const b = await body(req);
  if (!KEYS.includes(b.k)) return fail("Chiave non valida");
  const s = JSON.stringify(b.value ?? null);
  if (s.length > 800000) return fail("Troppo grande");
  await setJSON(key(uid, b.k), b.value ?? null);
  return json({ ok: true });
};

export const config = { path: "/api/kv", method: ["GET", "POST"] };
