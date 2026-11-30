// Coach Life su Cloudflare Workers: stesse funzioni di Netlify, instradate da qui.
// - /api/* e /corso/* → le funzioni in netlify/functions
// - tutto il resto → i file in public/
// - timer ogni minuto → lavori lunghi in coda; ogni 5 minuti → notifiche e controlli (scheduler)
import { enqueueJob, takeJobs, requeueJob, ensureSchema, getStore } from "./blobs-d1.mjs";
import { generateVAPIDKeys } from "./webpush.mjs";
import { migrate } from "./migrate.mjs";
import { reset } from "./reset.mjs";
import spagnoloEnc from "../netlify/private/spagnolo.enc";

import * as action from "../netlify/functions/action.mjs";
import * as auth from "../netlify/functions/auth.mjs";
import * as chat from "../netlify/functions/chat.mjs";
import * as corso from "../netlify/functions/corso.mjs";
import * as grow from "../netlify/functions/grow.mjs";
import * as kv from "../netlify/functions/kv.mjs";
import * as learn from "../netlify/functions/learn.mjs";
import * as live from "../netlify/functions/live.mjs";
import * as prof from "../netlify/functions/prof.mjs";
import * as push from "../netlify/functions/push.mjs";
import * as state from "../netlify/functions/state.mjs";
import * as transcribe from "../netlify/functions/transcribe.mjs";
import * as tts from "../netlify/functions/tts.mjs";
import * as worker from "../netlify/functions/worker.mjs";
import * as scheduler from "../netlify/functions/scheduler.mjs";

const MODULES = [action, auth, chat, corso, grow, kv, learn, live, prof, push, state, transcribe, tts, worker];
const ROUTES = MODULES.flatMap((mod) =>
  [].concat(mod.config?.path || []).map((p) => {
    const keys = [];
    const re = new RegExp("^" + p.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "/?$");
    return { re, keys, mod, methods: mod.config?.method ? [].concat(mod.config.method) : null };
  })
);

let booted = null;
async function boot(env) {
  globalThis.__cfEnv = env;
  globalThis.__cfPrivate = { "spagnolo.enc": spagnoloEnc };
  globalThis.__cfEnqueue = enqueueJob;
  for (const [k, v] of Object.entries(env)) if (typeof v === "string") process.env[k] = v;
  if (!booted) {
    booted = (async () => {
      await ensureSchema();
      // chiavi per le notifiche: se non sono nelle impostazioni le creo una volta e le salvo nel database
      if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
        const store = getStore();
        let k = await store.get("config/vapid", { type: "json" });
        if (!k) {
          k = await generateVAPIDKeys();
          await store.setJSON("config/vapid", k);
        }
        process.env.VAPID_PUBLIC_KEY = k.publicKey;
        process.env.VAPID_PRIVATE_KEY = k.privateKey;
      }
    })().catch((e) => {
      booted = null;
      throw e;
    });
  }
  await booted;
}

async function runJobs() {
  const secret = (await import("../netlify/lib/jobs.mjs")).workerSecret();
  const jobs = await takeJobs(3);
  for (const j of jobs) {
    try {
      await worker.default(new Request("https://coach-life.internal/api/worker", { method: "POST", headers: { "content-type": "application/json", "x-worker-secret": secret }, body: JSON.stringify(j.body) }));
    } catch (e) {
      console.error("job error", j.body?.job, e?.message);
      if (j.tries < 2) await requeueJob(j.body, j.tries + 1);
    }
  }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const isApi = url.pathname.startsWith("/api/") || url.pathname.startsWith("/corso/");
    if (!isApi) return env.ASSETS.fetch(req);
    try {
      await boot(env);
      if (url.pathname === "/api/migrate") return await migrate(req, env);
      if (url.pathname === "/api/reset") return await reset(req, env);
      for (const r of ROUTES) {
        const m = url.pathname.match(r.re);
        if (!m) continue;
        if (r.methods && !r.methods.includes(req.method)) return new Response(JSON.stringify({ error: "Metodo non permesso" }), { status: 405, headers: { "content-type": "application/json" } });
        const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        const res = await r.mod.default(req, { params });
        return res || new Response(null, { status: 202 });
      }
      return new Response(JSON.stringify({ error: "Non trovato" }), { status: 404, headers: { "content-type": "application/json" } });
    } catch (e) {
      console.error("errore", url.pathname, e?.stack || e);
      return new Response(JSON.stringify({ error: "Errore del server, riprova." }), { status: 500, headers: { "content-type": "application/json" } });
    }
  },

  async scheduled(event, env, ctx) {
    await boot(env);
    await runJobs();
    const minute = new Date(event.scheduledTime || Date.now()).getUTCMinutes();
    if (minute % 5 === 0) await scheduler.default();
  },
};
