// Lavori lunghi in background: generazione del piano e report.
import { setJSON, K } from "../lib/db.mjs";
import { body } from "../lib/http.mjs";
import { generatePlan, generateReport, generateAdapt } from "../lib/coach.mjs";
import { sendPush } from "../lib/push.mjs";
import { workerSecret } from "../lib/jobs.mjs";
import { buildCourse, fillMission, replanMission, generateWorkouts, setBodyBuilding } from "../lib/grow.mjs";
import { update } from "../lib/db.mjs";
import { defaultPlan } from "../lib/plan.mjs";

export default async (req) => {
  if (req.headers.get("x-worker-secret") !== workerSecret()) return;
  const b = await body(req);
  const { uid, job } = b;
  if (!uid) return;
  try {
    if (job === "plan") {
      await generatePlan(uid);
      await setJSON(K.job(uid), { job, status: "done", ts: Date.now() });
      await sendPush(uid, { body: "Il tuo piano è pronto. Aprilo e approvalo.", tag: "plan", url: "/" });
    } else if (job === "weekly" || job === "monthly") {
      const r = await generateReport(uid, job);
      await setJSON(K.job(uid), { job, status: "done", ts: Date.now() });
      await sendPush(uid, { body: r.notification || (job === "weekly" ? "Il report della settimana è pronto 📊" : "Il resoconto del mese è pronto 📊"), tag: job, url: "/#tu" });
    } else if (job === "course") {
      const c = await buildCourse(uid, b.courseId);
      await setJSON(K.job(uid), { job, status: "done", ts: Date.now() });
      await sendPush(uid, { body: `Il corso "${c.title}" è pronto: ${c.units.length} unità con quiz. Si studia.`, tag: "course", url: "/#studio" });
    } else if (job === "mission") {
      await fillMission(uid, b.missionId);
      await setJSON(K.job(uid), { job, status: "done", ts: Date.now() });
    } else if (job === "missionReplan") {
      try {
        await replanMission(uid, b.missionId);
      } finally {
        await update(K.plan(uid), defaultPlan, (p) => {
          const m = (p.missions || []).find((x) => x.id === b.missionId);
          if (m) m.building = false;
          return p;
        });
      }
      await setJSON(K.job(uid), { job, status: "done", ts: Date.now() });
    } else if (job === "workouts") {
      try {
        await generateWorkouts(uid);
      } finally {
        await setBodyBuilding(uid, false);
      }
      await setJSON(K.job(uid), { job, status: "done", ts: Date.now() });
    } else if (job === "adapt") {
      const prop = await generateAdapt(uid);
      await setJSON(K.job(uid), { job, status: "done", ts: Date.now() });
      if (prop) await sendPush(uid, { body: "Ho una proposta per migliorare la tua routine. Dai un'occhiata.", tag: "adapt", url: "/" });
    }
  } catch (e) {
    console.error("worker error", job, e);
    await setJSON(K.job(uid), { job, status: "error", error: String(e?.message || e), ts: Date.now() });
  }
};

export const config = { path: "/api/worker", background: true };
