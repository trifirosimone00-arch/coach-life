// Corsi personali e chi può vederli.
import { env } from "./http.mjs";

export const PRIVATE_COURSES = [{ id: "spagnolo", title: "Español en 30 días", sub: "il tuo corso con le dispense" }];

// Le email in PRIVATE_COURSE_EMAILS (se impostata), altrimenti ogni account.
export function canSeePrivate(email) {
  const list = String(env("PRIVATE_COURSE_EMAILS", "") || "").toLowerCase().split(/[,\s]+/).filter(Boolean);
  return !list.length || list.includes(String(email || "").toLowerCase());
}
