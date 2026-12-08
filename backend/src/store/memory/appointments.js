import { randomUUID } from "node:crypto";

/**
 * APPOINTMENT STORE (swap for your database).
 *
 * Status values: "booked" | "cancelled" | "completed".
 *
 * HOW DOUBLE BOOKING IS PREVENTED
 * Two maps below act as UNIQUE indexes that only cover rows with status "booked":
 *   doctorSlot  : doctorId|date|time   -> a doctor can't have two booked appointments in one slot
 *   patientSlot : patientId|date|time  -> a patient can't be in two places at the same time
 * `create` checks and inserts with NO `await` in between, and Node runs that block to completion before it
 * handles another request, so two simultaneous bookings can never both pass the check.
 *
 * The PostgreSQL version (./pg/appointments.js) enforces the same two rules with partial unique indexes,
 * defined in db/migrations/001_create_schema.sql. This in-memory copy is for development without a database.
 */
const byId = new Map();
const doctorSlot = new Map();
const patientSlot = new Map();

const dKey = (doctorId, date, time) => `${doctorId}|${date}|${time}`;
const pKey = (patientId, date, time) => `${patientId}|${date}|${time}`;
const conflict = (code) => Object.assign(new Error(code), { code });

const sortByStart = (rows) => rows.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

export const memoryAppointmentStore = {
  /**
   * Inserts a "booked" appointment, or throws code SLOT_TAKEN / PATIENT_BUSY.
   * Keep the check and the insert together with no `await` between them (see above).
   */
  async create({ doctorId, patientId, date, time, endTime, type, reason }) {
    if (doctorSlot.has(dKey(doctorId, date, time))) throw conflict("SLOT_TAKEN");
    if (patientSlot.has(pKey(patientId, date, time))) throw conflict("PATIENT_BUSY");
    const now = new Date().toISOString();
    const appt = {
      id: randomUUID(), doctorId, patientId, date, time, endTime, type, reason,
      status: "booked", cancelledBy: null, createdAt: now, updatedAt: now,
    };
    byId.set(appt.id, appt);
    doctorSlot.set(dKey(doctorId, date, time), appt.id);
    patientSlot.set(pKey(patientId, date, time), appt.id);
    return { ...appt };
  },

  async get(id) {
    const a = byId.get(id);
    return a ? { ...a } : null;
  },

  /** filter: { doctorId, patientId, status, from, to } (all optional; from/to are inclusive YYYY-MM-DD). */
  async list({ doctorId, patientId, status, from, to } = {}) {
    const out = [];
    for (const a of byId.values()) {
      if (doctorId && a.doctorId !== doctorId) continue;
      if (patientId && a.patientId !== patientId) continue;
      if (status && a.status !== status) continue;
      if (from && a.date < from) continue;
      if (to && a.date > to) continue;
      out.push({ ...a });
    }
    return sortByStart(out);
  },

  /** Times already booked for a doctor on a date, as a Set of "HH:MM". */
  async bookedTimes(doctorId, date) {
    const out = new Set();
    for (const a of byId.values()) {
      if (a.doctorId === doctorId && a.date === date && a.status === "booked") out.add(a.time);
    }
    return out;
  },

  /**
   * Compare-and-set: moves a BOOKED appointment to `status`. Returns the updated appointment, or null if it
   * isn't booked any more (someone else already cancelled or completed it). Frees the slot for new bookings.
   */
  async transition(id, status, patch = {}) {
    const cur = byId.get(id);
    if (!cur || cur.status !== "booked") return null;
    const next = { ...cur, ...patch, status, updatedAt: new Date().toISOString() };
    byId.set(id, next);
    doctorSlot.delete(dKey(cur.doctorId, cur.date, cur.time));
    patientSlot.delete(pKey(cur.patientId, cur.date, cur.time));
    return { ...next };
  },

  /** Used when a doctor is removed: cancels their booked appointments from `fromDate` on. Returns the count. */
  async cancelBookedForDoctorFrom(doctorId, fromDate, cancelledBy = "admin") {
    let n = 0;
    for (const a of [...byId.values()]) {
      if (a.doctorId === doctorId && a.status === "booked" && a.date >= fromDate) {
        if (await this.transition(a.id, "cancelled", { cancelledBy })) n++;
      }
    }
    return n;
  },
};
