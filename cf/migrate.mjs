// Copia una tantum dei dati da Netlify Blobs al database di Cloudflare.
// Attiva solo finché nelle impostazioni c'è NETLIFY_TOKEN (chiave temporanea di Netlify): dopo la copia va cancellata.
// GET /api/migrate → pagina con la barra di avanzamento; POST /api/migrate → copia un blocco di dati.
import { getStore } from "./blobs-d1.mjs";

const SITE = "896e08e0-2044-4cba-bbd4-1a2ebec24839"; // coach-life su Netlify
const STORES = ["site:coachlife", "coachlife"];
const API = "https://api.netlify.com/api/v1/blobs";
const SKIP = [/^users\/[^/]+\/push$/]; // le iscrizioni alle notifiche valgono solo per il vecchio indirizzo
const PER_STEP = 20; // Cloudflare gratis: massimo 50 richieste esterne per volta

const page = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Copia dati Coach Life</title>
<body style="font-family:system-ui;background:#090d12;color:#e6eef6;padding:32px 22px;max-width:520px;margin:auto">
<h2>Copia dei dati da Netlify</h2><p id=s>Avvio…</p><div style="height:10px;background:#1b2633;border-radius:6px"><div id=b style="height:10px;width:0;background:#29d3ff;border-radius:6px"></div></div><pre id=l style="white-space:pre-wrap;color:#8a96a3;font-size:12px"></pre>
<script>
let n=0;
async function step(){
  try{
    const r=await fetch(location.pathname,{method:"POST"});const j=await r.json();
    if(j.error){document.getElementById("s").textContent="Errore: "+j.error;return;}
    n=j.copied;document.getElementById("s").textContent=j.done?"Fatto! Copiati "+n+" elementi. Ora puoi aprire Coach Life e accedere.":"Copiati "+n+" elementi…";
    document.getElementById("b").style.width=j.done?"100%":Math.min(95,n/4)+"%";
    if(j.note)document.getElementById("l").textContent+=j.note+"\\n";
    if(!j.done)setTimeout(step,300);
  }catch(e){document.getElementById("s").textContent="Connessione persa, riprovo…";setTimeout(step,2000);}
}
step();
</script>`;

const pathKey = (key) => key.split("/").map(encodeURIComponent).join("/");

export async function migrate(req, env) {
  const token = env.NETLIFY_TOKEN;
  const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });
  if (!token) {
    // diagnostica: solo i NOMI delle impostazioni che il programma vede (mai i valori)
    const names = Object.keys(env).filter((k) => typeof env[k] === "string").map((k) => JSON.stringify(k));
    return json({ error: "Copia non attiva: manca NETLIFY_TOKEN nelle impostazioni di Cloudflare.", impostazioni_viste: names }, 403);
  }
  if (req.method === "GET") return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
  const store = getStore();
  const st = (await store.get("migrate/state", { type: "json" })) || { storeIdx: 0, cursor: null, queue: [], copied: 0, done: false };
  if (st.done) return json({ done: true, copied: st.copied });
  const auth = { authorization: `Bearer ${token}` };
  let note = "";
  // 1) se la coda è vuota, prendo la prossima pagina dell'elenco
  if (!st.queue.length) {
    const storeName = STORES[st.storeIdx];
    if (!storeName) return json({ error: "Non trovo i dati su Netlify (archivio coachlife vuoto?)" });
    const u = new URL(`${API}/${SITE}/${encodeURIComponent(storeName)}`);
    if (st.cursor) u.searchParams.set("cursor", st.cursor);
    const r = await fetch(u, { headers: auth });
    if (r.status === 401 || r.status === 403) return json({ error: "La chiave di Netlify non è valida o non ha accesso (" + r.status + ")" });
    const j = r.ok ? await r.json().catch(() => ({})) : {};
    const keys = (j.blobs || []).map((b) => b.key).filter((k) => !SKIP.some((re) => re.test(k)));
    if (!keys.length && !st.cursor && st.copied === 0) {
      // archivio con questo nome vuoto: provo il nome alternativo
      st.storeIdx += 1;
      note = `archivio "${storeName}": vuoto (${r.status}), provo l'altro nome`;
      await store.setJSON("migrate/state", st);
      return json({ done: false, copied: st.copied, note });
    }
    st.queue = keys;
    st.cursor = j.next_cursor || null;
    st.listDone = !j.next_cursor;
    note = `elenco: ${keys.length} elementi da "${storeName}"`;
  }
  // 2) copio un blocco
  const storeName = STORES[st.storeIdx];
  const batch = st.queue.splice(0, PER_STEP);
  for (const key of batch) {
    const r = await fetch(`${API}/${SITE}/${encodeURIComponent(storeName)}/${pathKey(key)}`, { headers: { ...auth, accept: "application/json;type=signed-url" } });
    if (!r.ok) {
      note += `\nsaltato ${key} (${r.status})`;
      continue;
    }
    let text;
    const ct = r.headers.get("content-type") || "";
    const maybe = await r.text();
    let signed = null;
    if (ct.includes("json")) {
      try {
        const j = JSON.parse(maybe);
        if (j && typeof j.url === "string" && Object.keys(j).length <= 2) signed = j.url;
      } catch {}
    }
    if (signed) {
      const r2 = await fetch(signed);
      if (!r2.ok) {
        note += `\nsaltato ${key} (${r2.status})`;
        continue;
      }
      text = await r2.text();
    } else text = maybe;
    await store.set(key, text);
    st.copied += 1;
  }
  if (!st.queue.length && st.listDone) st.done = true;
  await store.setJSON("migrate/state", st);
  return json({ done: st.done, copied: st.copied, note: note.trim() || undefined });
}
