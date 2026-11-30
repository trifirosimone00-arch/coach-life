// Copia una tantum dei dati da Netlify Blobs al database di Cloudflare.
// Attiva solo finché nelle impostazioni c'è NETLIFY_TOKEN (chiave temporanea di Netlify): dopo la copia va cancellata.
// GET /api/migrate → pagina con la barra di avanzamento; POST /api/migrate → copia un blocco di dati.
import { getStore } from "./blobs-d1.mjs";

const SITE = "896e08e0-2044-4cba-bbd4-1a2ebec24839"; // coach-life su Netlify
const STORES = ["site:coachlife", "coachlife"];
const API = "https://api.netlify.com/api/v1/blobs";
const SKIP = [/^users\/[^/]+\/push$/]; // le iscrizioni alle notifiche valgono solo per il vecchio indirizzo
const PER_STEP = 10; // Cloudflare gratis: massimo 50 richieste esterne per volta

const page = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Copia dati Coach Life</title>
<body style="font-family:system-ui;background:#090d12;color:#e6eef6;padding:32px 22px;max-width:520px;margin:auto">
<h2>Copia dei dati da Netlify</h2><p id=s>Avvio…</p><div style="height:10px;background:#1b2633;border-radius:6px"><div id=b style="height:10px;width:0;background:#29d3ff;border-radius:6px"></div></div><pre id=l style="white-space:pre-wrap;color:#8a96a3;font-size:12px"></pre>
<script>
let n=0;let first=true;
async function step(){
  try{
    const r=await fetch(location.pathname+(first&&location.search?location.search:""),{method:"POST"});first=false;const j=await r.json();
    if(j.error){document.getElementById("s").textContent="Errore: "+j.error;return;}
    n=j.copied;document.getElementById("s").textContent=j.done?(n?"Fatto! Copiati "+n+" elementi"+(j.skipped?" ("+j.skipped+" saltati)":"")+". Ora puoi aprire Coach Life e accedere.":"Non sono riuscito a copiare niente: leggi le righe grigie qui sotto e mandale a Claude."):"Copiati "+n+" elementi…";
    document.getElementById("b").style.width=j.done?"100%":Math.min(95,n/4)+"%";
    if(j.note)document.getElementById("l").textContent+=j.note+"\\n";
    if(!j.done)setTimeout(step,300);
  }catch(e){document.getElementById("s").textContent="Connessione persa, riprovo…";setTimeout(step,2000);}
}
step();
</script>`;

const enc = (key) => key.split("/").map(encodeURIComponent).join("/");
// modi di scrivere la chiave nell'indirizzo (Netlify può aver salvato "%40" come "@")
const variants = (key) => [...new Set([key, enc(key), enc(key).replace(/%40/g, "@")])];
// la chiave dell'email deve restare nel formato che usa l'app: emails/<email codificata>
const normKey = (key) => {
  if (!key.startsWith("emails/")) return key;
  let rest = key.slice(7);
  try {
    rest = decodeURIComponent(rest);
  } catch {}
  return "emails/" + encodeURIComponent(rest.toLowerCase());
};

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
  if (new URL(req.url).searchParams.has("reset") || (st.done && st.copied === 0)) {
    st.storeIdx = 0; st.cursor = null; st.queue = []; st.copied = 0; st.skipped = 0; st.done = false; st.listDone = false;
  }
  if (st.done) return json({ done: true, copied: st.copied });
  const auth = { authorization: `Bearer ${token}` };
  let note = "";
  // 1) se la coda è vuota, prendo la prossima pagina dell'elenco
  if (!st.queue.length) {
    const storeName = STORES[st.storeIdx];
    if (!storeName) return json({ error: "Non trovo i dati su Netlify (archivio coachlife vuoto?)" });
    const u = new URL(`${API}/${SITE}/${storeName}`);
    if (st.cursor) u.searchParams.set("cursor", st.cursor);
    const r = await fetch(u, { headers: auth });
    if (r.status === 401 || r.status === 403) return json({ error: "La chiave di Netlify non è valida o non ha accesso (" + r.status + ")" });
    const j = r.ok ? await r.json().catch(() => ({})) : {};
    const keys = (j.blobs || []).map((b) => b.key).filter((k) => !SKIP.some((re) => re.test(k)));
    if (!keys.length && !st.cursor && st.copied === 0) {
      // archivio con questo nome vuoto: provo il nome alternativo
      st.storeIdx += 1;
      note = `archivio "${storeName}": vuoto (${r.status} ${r.ok ? "" : (await r.text().catch(() => "")).slice(0, 120)}), provo l'altro nome`;
      await store.setJSON("migrate/state", st);
      return json({ done: false, copied: st.copied, note });
    }
    st.queue = keys;
    st.cursor = j.next_cursor || null;
    st.listDone = !j.next_cursor;
    note = `elenco: ${keys.length} elementi da "${storeName}" (${r.status})`;
  }
  // 2) copio un blocco
  const storeName = STORES[st.storeIdx];
  const batch = st.queue.splice(0, PER_STEP);
  for (const key of batch) {
    // come la libreria di Netlify: l'API risponde con un indirizzo firmato {url}, poi si scarica il contenuto da lì
    let text = null;
    let why = "";
    for (const k of variants(key)) {
      const r = await fetch(`${API}/${SITE}/${storeName}/${k}`, { headers: auth });
      if (r.status === 404) {
        why = "404";
        continue;
      }
      const body = await r.text();
      if (!r.ok) {
        why = `${r.status} ${body.slice(0, 120)}`;
        continue;
      }
      let signed = null;
      try {
        const j = JSON.parse(body);
        if (j && typeof j.url === "string") signed = j.url;
      } catch {}
      if (!signed) {
        text = body;
        break;
      }
      const r2 = await fetch(signed);
      if (!r2.ok) {
        why = `firmato ${r2.status}`;
        continue;
      }
      text = await r2.text();
      break;
    }
    if (text === null) {
      st.skipped = (st.skipped || 0) + 1;
      note += `\nsaltato ${key.replace(/[^/]+$/, "…")} (${why})`;
      continue;
    }
    await store.set(normKey(key), text);
    st.copied += 1;
  }
  if (!st.queue.length && st.listDone) st.done = true;
  await store.setJSON("migrate/state", st);
  return json({ done: st.done, copied: st.copied, skipped: st.skipped || 0, note: note.trim() || undefined });
}
