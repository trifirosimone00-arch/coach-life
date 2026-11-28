// Missioni, corpo e corsi: le azioni che usano l'AI o il lavoro in background.
import { userFrom } from "../lib/auth.mjs";
import { getJSON, setJSON, update, K } from "../lib/db.mjs";
import { json, fail, body, siteUrl } from "../lib/http.mjs";
import { defaultPlan, normPlan, addPoints } from "../lib/plan.mjs";
import { createMissionPlaceholder, setBodyBuilding, getCourses, saveCourse, newCourse, COURSE_MAX_CHARS } from "../lib/grow.mjs";
import { startJob } from "../lib/jobs.mjs";
import { snapshot } from "../lib/snapshot.mjs";

async function handle(uid, b, req) {
  const out = {};
  switch (b.kind) {
    case "mission.create": {
      if (!String(b.title || "").trim()) throw new Error("Dai un nome alla missione");
      out.mission = await createMissionPlaceholder(uid, { ...b, kind: b.missionKind });
      await startJob(siteUrl(req), uid, "mission", { missionId: out.mission.id });
      break;
    }
    case "mission.replan":
      await update(K.plan(uid), defaultPlan, (p) => {
        const m = (p.missions || []).find((x) => x.id === b.missionId);
        if (m) m.building = true;
        return p;
      });
      await startJob(siteUrl(req), uid, "missionReplan", { missionId: b.missionId });
      break;
    case "body.save": {
      await update(K.plan(uid), defaultPlan, (p) => {
        const next = normPlan({ ...p, body: { ...(p.body || {}), ...(b.body || {}) } }, p);
        next.status = p.status;
        return next;
      });
      if (b.workouts) {
        await setBodyBuilding(uid, true);
        await startJob(siteUrl(req), uid, "workouts");
      }
      break;
    }
    case "body.workouts":
      await setBodyBuilding(uid, true);
      await startJob(siteUrl(req), uid, "workouts");
      break;
    case "course.create": {
      const text = String(b.text || "").slice(0, COURSE_MAX_CHARS);
      if (text.trim().length < 300) throw new Error("Il materiale è troppo corto: carica un PDF o un testo più lungo");
      const c = newCourse({ title: b.title, goal: b.goal, examDate: b.examDate });
      await setJSON(K.courseText(uid, c.id), text);
      await saveCourse(uid, c);
      await startJob(siteUrl(req), uid, "course", { courseId: c.id });
      out.course = { id: c.id };
      break;
    }
    case "course.link": {
      const url = String(b.url || "").trim();
      if (!/^https?:\/\//i.test(url)) throw new Error("Incolla un link che inizia con https://");
      await saveCourse(uid, newCourse({ title: b.title || "Corso", goal: b.goal, kind: "link", url }));
      break;
    }
    case "course.retry": {
      const c = (await getCourses(uid)).find((x) => x.id === b.courseId);
      if (!c) throw new Error("Corso non trovato");
      c.status = "building";
      c.error = null;
      await saveCourse(uid, c);
      await startJob(siteUrl(req), uid, "course", { courseId: c.id });
      break;
    }
    case "course.result": {
      const list = await getCourses(uid);
      const c = list.find((x) => x.id === b.courseId);
      if (!c) throw new Error("Corso non trovato");
      const score = Math.max(0, Number(b.score) || 0);
      const total = Math.max(1, Number(b.total) || 1);
      const ratio = score / total;
      if (b.unitId) {
        const u = c.units.find((x) => x.id === b.unitId);
        if (!u) throw new Error("Unità non trovata");
        const first = (u.best ?? 0) < 0.6 && ratio >= 0.6;
        u.best = Math.max(u.best ?? 0, ratio);
        u.tries = (u.tries || 0) + 1;
        u.wrong = Array.isArray(b.wrong) ? b.wrong.slice(0, 30) : u.wrong || [];
        if (first) await addPoints(uid, 15, `Unità superata: ${u.title}`);
        // la tappa della missione collegata si spunta da sola
        if (first && c.missionId) {
          await update(K.plan(uid), defaultPlan, (p) => {
            const m = (p.missions || []).find((x) => x.id === c.missionId);
            const st = m?.steps.find((x) => !x.done && x.title.startsWith(u.title));
            if (st) {
              st.done = true;
              st.doneAt = Date.now();
            }
            return p;
          });
        }
      } else {
        c.exams = [...(c.exams || []), { ts: Date.now(), score, total }].slice(-20);
        if (ratio >= 0.6) await addPoints(uid, 25, `Simulazione superata: ${c.title}`);
      }
      await saveCourse(uid, c);
      out.result = { ratio, passed: ratio >= 0.6 };
      break;
    }
    case "course.delete":
      await update(K.courses(uid), [], (list) => list.filter((x) => x.id !== b.courseId));
      break;
    default:
      throw new Error("Tipo sconosciuto");
  }
  return out;
}

export default async (req) => {
  if (req.method !== "POST") return fail("Metodo non permesso", 405);
  const uid = await userFrom(req);
  if (!uid) return fail("Non autenticato", 401);
  const b = await body(req);
  try {
    const out = await handle(uid, b, req);
    return json({ ok: true, ...out, state: await snapshot(uid) });
  } catch (e) {
    console.error("grow error", b.kind, e);
    const msg = /credit balance|billing|quota|insufficient/i.test(String(e?.message || "")) ? "Crediti AI finiti: ricaricali per far ripartire il coach." : e?.status === 429 ? "Il coach è sovraccarico, riprova tra un minuto." : e?.status ? "Il coach non ha risposto, riprova." : e.message || "Errore";
    return fail(msg, 400);
  }
};

export const config = { path: "/api/grow", method: ["POST"] };
