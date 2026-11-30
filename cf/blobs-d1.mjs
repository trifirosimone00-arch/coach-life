// Su Cloudflare l'archivio dati è un database D1 (SQLite) al posto di Netlify Blobs.
// Stessa interfaccia di @netlify/blobs usata da netlify/lib/db.mjs: get, setJSON, set, delete, list.
let ready = null;

function db() {
  const d = globalThis.__cfEnv?.DB;
  if (!d) throw new Error("Database D1 non collegato (binding DB)");
  return d;
}

export function ensureSchema() {
  if (!ready) {
    ready = db()
      .batch([
        db().prepare("CREATE TABLE IF NOT EXISTS blobs (k TEXT PRIMARY KEY, v TEXT NOT NULL, t INTEGER NOT NULL)"),
        db().prepare("CREATE TABLE IF NOT EXISTS jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL, t INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0)"),
      ])
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

export function getStore() {
  return {
    async get(key, opts = {}) {
      await ensureSchema();
      const row = await db().prepare("SELECT v FROM blobs WHERE k = ?").bind(key).first();
      if (!row) return null;
      return opts.type === "json" ? JSON.parse(row.v) : row.v;
    },
    async setJSON(key, value) {
      return this.set(key, JSON.stringify(value));
    },
    async set(key, value) {
      await ensureSchema();
      await db().prepare("INSERT INTO blobs (k, v, t) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, t = excluded.t").bind(key, String(value), Date.now()).run();
    },
    async delete(key) {
      await ensureSchema();
      await db().prepare("DELETE FROM blobs WHERE k = ?").bind(key).run();
    },
    async list({ prefix = "" } = {}) {
      await ensureSchema();
      const { results } = await db().prepare("SELECT k FROM blobs WHERE k >= ? AND k < ? ORDER BY k").bind(prefix, prefix + "￿").all();
      return { blobs: results.map((r) => ({ key: r.k })), directories: [] };
    },
  };
}

// Coda dei lavori lunghi (piano, missioni, corsi...): li esegue il timer ogni minuto.
export async function enqueueJob(body) {
  await ensureSchema();
  await db().prepare("INSERT INTO jobs (body, t) VALUES (?, ?)").bind(JSON.stringify(body), Date.now()).run();
}

export async function takeJobs(limit = 3) {
  await ensureSchema();
  const { results } = await db().prepare("SELECT id, body, tries FROM jobs ORDER BY id LIMIT ?").bind(limit).all();
  if (results.length) await db().prepare(`DELETE FROM jobs WHERE id IN (${results.map(() => "?").join(",")})`).bind(...results.map((r) => r.id)).run();
  return results.map((r) => ({ id: r.id, tries: r.tries, body: JSON.parse(r.body) }));
}

export async function requeueJob(body, tries) {
  await ensureSchema();
  await db().prepare("INSERT INTO jobs (body, t, tries) VALUES (?, ?, ?)").bind(JSON.stringify(body), Date.now(), tries).run();
}
