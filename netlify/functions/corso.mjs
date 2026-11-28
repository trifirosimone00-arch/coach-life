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
function decrypt(b64) {
  const key = Buffer.from(env("PRIVATE_COURSE_KEY", "") || "", "base64");
  if (key.length !== 32) return null;
  const raw = Buffer.from(b64.trim(), "base64");
  const d = crypto.createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}

function readFile(name) {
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
  try {
    const enc = readFile(FILES[id]);
    html = enc ? decrypt(enc) : null;
  } catch (e) {
    console.error("corso decrypt", e?.message);
  }
  if (!html) return page("Il corso non è disponibile in questo momento.");
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-robots-tag": "noindex" } });
};

export const config = { path: "/corso/:id", method: ["GET"] };
