import { config } from "../config.js";

/**
 * Date/time helpers. Appointment dates are plain "YYYY-MM-DD" strings and times are "HH:MM" (24-hour),
 * both in the HOSPITAL's time zone (config.hospitalTz), never the server's or the browser's.
 */

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]; // same as DAYS in validators.js
const pad = (n) => String(n).padStart(2, "0");

/** True only for real calendar dates ("2026-02-30" is rejected). */
export function isRealDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export const toMinutes = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const fromMinutes = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;

/** "Monday".."Sunday" for a YYYY-MM-DD date (same names and order as the availability rows). */
export function weekdayName(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return WEEKDAYS[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7];
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** Current date and minutes-since-midnight in the hospital's time zone. `at` is for tests. */
export function hospitalNow(at = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: config.hospitalTz, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(at).map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Every slot start time for one availability row: from `start`, while the whole slot still ends by `end`. */
export function slotTimes(row, slotMinutes = config.slotMinutes) {
  if (!row || !row.on) return [];
  const out = [];
  for (let t = toMinutes(row.start); t + slotMinutes <= toMinutes(row.end); t += slotMinutes) out.push(fromMinutes(t));
  return out;
}
