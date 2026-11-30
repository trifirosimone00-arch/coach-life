// Gestione orari nel fuso dell'utente (default Europe/Rome).
const DOW = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

// FAKE_NOW serve solo per le prove in locale (es. "2026-11-30T10:40:00+01:00").
const realNow = () => (process.env.FAKE_NOW ? new Date(process.env.FAKE_NOW) : new Date());

export function nowParts(tz = "Europe/Rome", at = realNow()) {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  const hour = Number(p.hour) % 24;
  const minute = Number(p.minute);
  // La giornata finisce alle 4 di notte: tra mezzanotte e le 4 si è ancora nella sera del giorno prima
  // (stesso confine usato per gli orari dopo mezzanotte, es. 00:45 = fine serata).
  if (hour < 4) {
    const q = Object.fromEntries(f.formatToParts(new Date(at.getTime() - 5 * 3600 * 1000)).map((x) => [x.type, x.value]));
    p.year = q.year;
    p.month = q.month;
    p.day = q.day;
    p.weekday = q.weekday;
  }
  const date = `${p.year}-${p.month}-${p.day}`;
  return {
    date,
    month: date.slice(0, 7),
    dow: DOW[p.weekday],
    hour,
    minute,
    minutes: hour * 60 + minute,
    hhmm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

export function toMin(hhmm) {
  if (!hhmm || typeof hhmm !== "string") return null;
  const m = hhmm.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function fromMin(min) {
  min = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export function addDays(date, n) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dowOf(date) {
  const d = new Date(date + "T12:00:00Z").getUTCDay(); // 0 = domenica
  return d === 0 ? 7 : d;
}

export function daysBetween(a, b) {
  return Math.round((new Date(b + "T12:00:00Z") - new Date(a + "T12:00:00Z")) / 86400000);
}

export function lastDayOfMonth(date) {
  const d = new Date(date.slice(0, 7) + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

export function weekStart(date) {
  return addDays(date, 1 - dowOf(date));
}

export const DAY_NAMES = ["", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];

export function itDate(date) {
  const [y, m, d] = date.split("-").map(Number);
  const months = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
  return `${DAY_NAMES[dowOf(date)]} ${d} ${months[m - 1]} ${y}`;
}
