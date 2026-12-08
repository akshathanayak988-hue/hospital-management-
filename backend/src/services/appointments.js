import { config } from "../config.js";
import { userStore } from "../store/users.js";
import { doctorStore } from "../store/doctors.js";
import { appointmentStore } from "../store/appointments.js";
import { getDoctor } from "./doctors.js";
import { HttpError } from "../utils/http.js";
import { addDays, fromMinutes, hospitalNow, slotTimes, toMinutes, weekdayName } from "../utils/time.js";

/* ---------- rules ---------- */

const fieldError = (field, message) =>
  new HttpError(400, "VALIDATION_ERROR", "Please correct the highlighted fields.", { [field]: message });

/** Dates: today up to config.maxAdvanceDays ahead, in the hospital's time zone. */
function assertBookableDate(date) {
  const today = hospitalNow().date;
  if (date < today) throw fieldError("date", "Choose today or a later date.");
  if (date > addDays(today, config.maxAdvanceDays)) {
    throw fieldError("date", `Appointments can be booked up to ${config.maxAdvanceDays} days ahead.`);
  }
}

/** True if a slot starting at date/time is still at least `leadMinutes` away. */
function startsAfter(date, time, leadMinutes, now = hospitalNow()) {
  return date > now.date || (date === now.date && toMinutes(time) >= now.minutes + leadMinutes);
}
const hasStarted = (date, time, now = hospitalNow()) =>
  date < now.date || (date === now.date && toMinutes(time) <= now.minutes);

const endOf = (time) => fromMinutes(toMinutes(time) + config.slotMinutes);

/* ---------- output shape ---------- */

/** One shape for every role. Names are looked up live; a removed doctor shows as null. */
async function present(a) {
  const [doctorUser, profile, patientUser] = await Promise.all([
    userStore.findById(a.doctorId), doctorStore.get(a.doctorId), userStore.findById(a.patientId),
  ]);
  return {
    id: a.id,
    doctorId: a.doctorId,
    doctorName: doctorUser?.fullName ?? null,
    specialty: profile?.specialty ?? null,
    patientId: a.patientId,
    patientName: patientUser?.fullName ?? null,
    patientPhone: patientUser?.phone ?? null,
    date: a.date, time: a.time, endTime: a.endTime,
    type: a.type, reason: a.reason,
    status: a.status, cancelledBy: a.cancelledBy,
    createdAt: a.createdAt, updatedAt: a.updatedAt,
  };
}
const presentAll = (rows) => Promise.all(rows.map(present));

/* ---------- availability ---------- */

/**
 * Every slot the doctor offers on `date`, each flagged available or already booked. Slots that have passed
 * (or start within config.minLeadMinutes) are left out. It never says WHO booked a slot.
 */
export async function getSlots({ doctorId, date }) {
  assertBookableDate(date);
  const doctor = await getDoctor(doctorId, false); // 404 if missing or inactive
  const row = doctor.availability.find((r) => r.dayName === weekdayName(date));
  const now = hospitalNow();
  const booked = await appointmentStore.bookedTimes(doctorId, date);
  const slots = slotTimes(row)
    .filter((t) => startsAfter(date, t, config.minLeadMinutes, now))
    .map((time) => ({ time, endTime: endOf(time), available: !booked.has(time) }));
  return { doctorId, date, dayOff: !row?.on, slotMinutes: config.slotMinutes, slots };
}

/* ---------- booking ---------- */

/**
 * The patient is always the signed-in user (never read from the request body).
 * Everything is checked here for a clear error message, but the final say belongs to appointmentStore.create:
 * it re-checks the slot and inserts in one step, so two people booking the same slot at the same moment
 * can never both succeed. The loser gets 409 SLOT_TAKEN.
 */
export async function book(patient, { doctorId, date, time, type, reason }) {
  assertBookableDate(date);
  const doctor = await getDoctor(doctorId, false); // 404 if missing or inactive
  const day = weekdayName(date);
  const row = doctor.availability.find((r) => r.dayName === day);
  if (!row?.on) throw fieldError("date", `Dr. ${doctor.name} doesn't see patients on ${day}s. Choose another date.`);
  if (!slotTimes(row).includes(time)) throw fieldError("time", "Choose one of the available times.");
  if (!startsAfter(date, time, config.minLeadMinutes)) {
    throw fieldError("time", "That time has passed or is too soon to book. Choose a later time.");
  }

  let appt;
  try {
    appt = await appointmentStore.create({
      doctorId, patientId: patient.id, date, time, endTime: endOf(time), type, reason: reason || "",
    });
  } catch (e) {
    if (e.code === "SLOT_TAKEN") {
      const msg = "That time was just booked. Please choose another.";
      throw new HttpError(409, "SLOT_TAKEN", msg, { time: msg });
    }
    if (e.code === "DOCTOR_NOT_FOUND") throw new HttpError(404, "NOT_FOUND", "Doctor not found.");
    if (e.code === "PATIENT_BUSY") {
      const msg = "You already have an appointment at that time.";
      throw new HttpError(409, "PATIENT_BUSY", msg, { time: msg });
    }
    throw e;
  }
  return present(appt);
}

/* ---------- lists ---------- */

// The role decides whose rows come back; the id always comes from the session, never from the query string.
export async function listForPatient(patientId, query) {
  return presentAll(await appointmentStore.list({ ...query, patientId }));
}
export async function listForDoctor(doctorId, query) {
  return presentAll(await appointmentStore.list({ ...query, doctorId }));
}
export async function listAll(query) {
  return presentAll(await appointmentStore.list(query));
}

/* ---------- changing an appointment ---------- */

/** Patients and doctors can only reach their own. Anyone else gets 404, so ids can't be probed. */
async function loadFor(user, id) {
  const a = await appointmentStore.get(id);
  const allowed = a && (
    user.role === "admin" ||
    (user.role === "doctor" && a.doctorId === user.id) ||
    (user.role === "patient" && a.patientId === user.id)
  );
  if (!allowed) throw new HttpError(404, "NOT_FOUND", "Appointment not found.");
  return a;
}
const notBooked = (a) => new HttpError(409, "INVALID_STATE", `This appointment is already ${a.status}.`);

/** booked -> cancelled. Patient (own), doctor (own) or admin (any). */
export async function cancel(user, id) {
  const a = await loadFor(user, id);
  if (a.status !== "booked") throw notBooked(a);
  if (user.role === "patient" && hasStarted(a.date, a.time)) {
    throw new HttpError(409, "TOO_LATE", "This appointment has already started, so it can't be cancelled online. Please contact the hospital.");
  }
  // transition() only succeeds if it is STILL booked, so two people cancelling at once can't both "win".
  const next = await appointmentStore.transition(id, "cancelled", { cancelledBy: user.role });
  if (!next) throw notBooked((await appointmentStore.get(id)) ?? a);
  return present(next);
}

/** Doctor (own) or admin. The only values a person can set are "completed" and "cancelled". */
export async function setStatus(user, id, status) {
  if (status === "cancelled") return cancel(user, id);
  const a = await loadFor(user, id);
  if (a.status !== "booked") throw notBooked(a);
  if (a.date > hospitalNow().date) {
    throw new HttpError(409, "TOO_EARLY", "An appointment can be marked completed on or after its date.");
  }
  const next = await appointmentStore.transition(id, "completed");
  if (!next) throw notBooked((await appointmentStore.get(id)) ?? a);
  return present(next);
}
