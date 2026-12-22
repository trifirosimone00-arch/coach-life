// Corsi personali (es. "Español en 30 días"): pagina servita solo a chi ha accesso.
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { userFrom } from "../lib/auth.mjs";
import { getJSON, K } from "../lib/db.mjs";
import { canSeePrivate } from "../lib/private.mjs";
import { env } from "../lib/http.mjs";

const FILES = { spagnolo: "spagnolo.enc" };

// Il corso è salvato cifrato nel repository (che è pubblico): la chiave sta solo su Netlify.
// WebCrypto: funziona sia su Netlify sia su Cloudflare
async function decrypt(b64) {
  const keyBytes = Buffer.from(env("PRIVATE_COURSE_KEY", "") || "", "base64");
  if (keyBytes.length !== 32) return null;
  const raw = Buffer.from(b64.trim(), "base64");
  const key = await globalThis.crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  // AES-GCM di WebCrypto vuole il tag in fondo: [testo cifrato | tag]
  const data = Buffer.concat([raw.subarray(28), raw.subarray(12, 28)]);
  const out = await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.subarray(0, 12) }, key, data);
  return Buffer.from(out).toString("utf8");
}

function readFile(name) {
  if (globalThis.__cfPrivate?.[name]) return globalThis.__cfPrivate[name];
  const tries = [path.resolve(process.cwd(), "netlify/private", name), path.resolve(path.dirname(new URL(import.meta.url).pathname), "../private", name)];
  for (const p of tries) {
    try {
      return fs.readFileSync(p, "utf8");
    } catch {}
  }
  return null;
}

const page = (msg) => new Response(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:system-ui;background:#090d12;color:#e6eef6;padding:40px 24px"><p>${msg}</p><p><a href="/#studio" style="color:#a78bfa">Torna a Coach Life</a></p>`, { status: 403, headers: { "content-type": "text/html; charset=utf-8" } });

export default async (req, context) => {
  const url = new URL(req.url);
  const id = context?.params?.id || url.pathname.split("/").pop();
  if (!FILES[id]) return page("Corso non trovato.");
  const t = url.searchParams.get("t");
  const headers = new Headers(req.headers);
  if (t && !headers.get("authorization")) headers.set("authorization", "Bearer " + t);
  const uid = await userFrom(new Request(req.url, { headers }));
  if (!uid) return page("Accedi a Coach Life per aprire il corso.");
  const profile = await getJSON(K.profile(uid), {});
  if (!canSeePrivate(profile.email)) return page("Questo corso è personale.");
  let html = null;
  // Versione aggiornata del corso salvata nel tuo account (se c'è), altrimenti quella cifrata del repository
  try {
    const mine = await getJSON(`users/${uid}/kv/corso_${id}`, null);
    if (typeof mine === "string" && mine.startsWith("<")) html = mine;
  } catch {}
  if (!html) try {
    const enc = readFile(FILES[id]);
    html = enc ? await decrypt(enc) : null;
  } catch (e) {
    console.error("corso decrypt", e?.message);
  }
  if (!html) return page("Il corso non è disponibile in questo momento.");
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-robots-tag": "noindex" } });
};

export const config = { path: "/corso/:id", method: ["GET"] };
