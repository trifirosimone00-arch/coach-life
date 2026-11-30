// Reimposta la password di un account. Funziona solo se su Cloudflare c'è il Secret RESET_KEY
// (una parola che sceglie il proprietario): chi non ha accesso a Cloudflare non può usarla.
import { getJSON, setJSON, K } from "../netlify/lib/db.mjs";
import { hashPassword } from "../netlify/lib/auth.mjs";

const page = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Nuova password Coach Life</title>
<body style="font-family:system-ui;background:#090d12;color:#e6eef6;padding:32px 22px;max-width:480px;margin:auto">
<h2>Nuova password</h2>
<p style="color:#8a96a3">1) Scrivi la parola che hai messo su Cloudflare come RESET_KEY e premi "Mostra account".</p>
<input id=k type=password placeholder="RESET_KEY" style="width:100%;padding:12px;border-radius:10px;border:1px solid #2a3542;background:#111922;color:#fff;font-size:16px">
<button onclick="go(false)" style="margin:10px 0;padding:12px 16px;border-radius:10px;border:0;background:#29d3ff;font-weight:600">Mostra account</button>
<div id=acc></div>
<div id=f style="display:none"><p style="color:#8a96a3">2) Scegli l'account e scrivi la password nuova (almeno 6 caratteri).</p>
<select id=e style="width:100%;padding:12px;border-radius:10px;background:#111922;color:#fff;font-size:16px"></select>
<input id=p type=text placeholder="password nuova" style="width:100%;margin-top:10px;padding:12px;border-radius:10px;border:1px solid #2a3542;background:#111922;color:#fff;font-size:16px">
<button onclick="go(true)" style="margin:10px 0;padding:12px 16px;border-radius:10px;border:0;background:#2bd67b;font-weight:600">Salva password</button></div>
<p id=s></p>
<script>
async function go(save){
  const body={key:document.getElementById("k").value};
  if(save){body.email=document.getElementById("e").value;body.password=document.getElementById("p").value;}
  const r=await fetch(location.pathname,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
  const j=await r.json();const s=document.getElementById("s");
  if(j.error){s.textContent="Errore: "+j.error;return;}
  if(j.accounts){document.getElementById("e").innerHTML=j.accounts.map(a=>"<option value='"+a.email+"'>"+a.email+(a.name?" ("+a.name+")":"")+"</option>").join("");document.getElementById("f").style.display="block";s.textContent="";}
  if(j.ok){s.textContent="Fatto! Ora accedi a Coach Life con "+j.email+" e la password nuova.";}
}
</script>`;

export async function reset(req, env) {
  const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });
  const key = env.RESET_KEY;
  if (!key) return json({ error: "Funzione spenta: manca il Secret RESET_KEY su Cloudflare." }, 403);
  if (req.method === "GET") return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
  const b = await req.json().catch(() => ({}));
  if (String(b.key || "") !== key) {
    await new Promise((r) => setTimeout(r, 1500)); // rallenta chi prova a indovinare
    return json({ error: "Parola sbagliata" }, 403);
  }
  if (!b.email) {
    const ids = (await getJSON(K.usersIndex(), [])) || [];
    const accounts = [];
    for (const id of ids.slice(0, 40)) {
      const acc = await getJSON(K.account(id));
      const prof = await getJSON(K.profile(id));
      if (acc?.email) accounts.push({ email: acc.email, name: prof?.name || "" });
    }
    return json({ accounts });
  }
  const email = String(b.email).trim().toLowerCase();
  if (!b.password || String(b.password).length < 6) return json({ error: "La password deve avere almeno 6 caratteri" });
  const ref = await getJSON(K.email(email));
  if (!ref) return json({ error: "Account non trovato" });
  const acc = await getJSON(K.account(ref.uid));
  if (!acc) return json({ error: "Account non trovato" });
  acc.hash = await hashPassword(String(b.password));
  await setJSON(K.account(ref.uid), acc);
  return json({ ok: true, email });
}
