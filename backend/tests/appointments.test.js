import "./helpers/env.js";
import test from "node:test";
import assert from "node:assert/strict";
import { userStore } from "../src/store/users.js";
import { appointmentStore } from "../src/store/appointments.js";
import { createDoctor, removeDoctor, setStatus as setDoctorStatus } from "../src/services/doctors.js";
import * as appts from "../src/services/appointments.js";
import { addDays, hospitalNow, weekdayName } from "../src/utils/time.js";

/* ---------- helpers ---------- */
let n = 0;
const makePatient = (name = "Test Patient") =>
  userStore.create({ fullName: name, email: `patient${++n}@test.example`, phone: "9000000000", passwordHash: "not-a-real-hash", role: "patient" });
const makeDoctor = (over = {}) =>
  createDoctor({ fullName: "Test Doctor", email: `doctor${++n}@test.example`, phone: "9000000001", password: "Passw0rdTest",
    specialty: "Cardiology", regNo: `REG-${++n}`, experience: 5, ...over });

const today = () => hospitalNow().date;
// A Monday-to-Friday date a week or so ahead (new doctors work Mon-Fri 09:00-17:00 by default).
const workday = (offset = 7) => { let d = addDays(today(), offset); while (["Saturday", "Sunday"].includes(weekdayName(d))) d = addDays(d, 1); return d; };
const saturday = () => { let d = addDays(today(), 7); while (weekdayName(d) !== "Saturday") d = addDays(d, 1); return d; };
const asPatient = (p) => ({ id: p.id, role: "patient" });
const asDoctor = (d) => ({ id: d.id, role: "doctor" });
const admin = { id: "admin-1", role: "admin" };

const rejects = (promise, code, status) =>
  assert.rejects(promise, (e) => { assert.equal(e.code, code); if (status) assert.equal(e.status, status); return true; });

/* ---------- slots ---------- */
test("slots: a working day has 16 half-hour slots from 09:00 to 16:30, all free", async () => {
  const doc = await makeDoctor();
  const r = await appts.getSlots({ doctorId: doc.id, date: workday() });
  assert.equal(r.dayOff, false);
  assert.equal(r.slots.length, 16);
  assert.equal(r.slots[0].time, "09:00");
  assert.equal(r.slots.at(-1).time, "16:30");
  assert.ok(r.slots.every((s) => s.available));
});

test("slots: a day off returns no slots", async () => {
  const doc = await makeDoctor();
  const r = await appts.getSlots({ doctorId: doc.id, date: saturday() });
  assert.equal(r.dayOff, true);
  assert.equal(r.slots.length, 0);
});

test("slots: past dates and dates too far ahead are refused", async () => {
  const doc = await makeDoctor();
  await rejects(appts.getSlots({ doctorId: doc.id, date: addDays(today(), -1) }), "VALIDATION_ERROR", 400);
  await rejects(appts.getSlots({ doctorId: doc.id, date: addDays(today(), 61) }), "VALIDATION_ERROR", 400);
});

/* ---------- booking ---------- */
test("book: succeeds, returns names, and the slot then shows as taken", async () => {
  const doc = await makeDoctor({ fullName: "Booked Doctor" });
  const pat = await makePatient("Booking Patient");
  const date = workday();
  const a = await appts.book(asPatient(pat), { doctorId: doc.id, date, time: "09:00", type: "Consultation", reason: "Cough" });
  assert.equal(a.status, "booked");
  assert.equal(a.doctorName, "Booked Doctor");
  assert.equal(a.patientName, "Booking Patient");
  assert.equal(a.endTime, "09:30");
  const slots = await appts.getSlots({ doctorId: doc.id, date });
  assert.equal(slots.slots.find((s) => s.time === "09:00").available, false);
  assert.equal(slots.slots.find((s) => s.time === "09:30").available, true);
});

test("duplicate booking is prevented: a second patient gets 409 SLOT_TAKEN", async () => {
  const doc = await makeDoctor();
  const [p1, p2] = [await makePatient(), await makePatient()];
  const date = workday();
  await appts.book(asPatient(p1), { doctorId: doc.id, date, time: "10:00", type: "Consultation" });
  await rejects(appts.book(asPatient(p2), { doctorId: doc.id, date, time: "10:00", type: "Consultation" }), "SLOT_TAKEN", 409);
});

test("a patient cannot be booked with two doctors at the same time (409 PATIENT_BUSY)", async () => {
  const [d1, d2] = [await makeDoctor(), await makeDoctor()];
  const pat = await makePatient();
  const date = workday();
  await appts.book(asPatient(pat), { doctorId: d1.id, date, time: "11:00", type: "Consultation" });
  await rejects(appts.book(asPatient(pat), { doctorId: d2.id, date, time: "11:00", type: "Consultation" }), "PATIENT_BUSY", 409);
});

test("two patients booking the same slot at the same moment: exactly one wins", async () => {
  const doc = await makeDoctor();
  const [p1, p2] = [await makePatient(), await makePatient()];
  const date = workday();
  const body = { doctorId: doc.id, date, time: "12:00", type: "Consultation" };
  const results = await Promise.allSettled([appts.book(asPatient(p1), body), appts.book(asPatient(p2), body)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const lost = results.find((r) => r.status === "rejected");
  assert.equal(lost.reason.code, "SLOT_TAKEN");
});

test("book: rejects a day off, an off-grid time, a past date, too far ahead, and unknown or inactive doctors", async () => {
  const doc = await makeDoctor();
  const pat = asPatient(await makePatient());
  const base = { doctorId: doc.id, type: "Consultation" };
  await rejects(appts.book(pat, { ...base, date: saturday(), time: "10:00" }), "VALIDATION_ERROR", 400);
  await rejects(appts.book(pat, { ...base, date: workday(), time: "09:15" }), "VALIDATION_ERROR", 400);
  await rejects(appts.book(pat, { ...base, date: addDays(today(), -2), time: "10:00" }), "VALIDATION_ERROR", 400);
  await rejects(appts.book(pat, { ...base, date: addDays(today(), 61), time: "10:00" }), "VALIDATION_ERROR", 400);
  await rejects(appts.book(pat, { doctorId: "no-such-doctor", date: workday(), time: "10:00", type: "Consultation" }), "NOT_FOUND", 404);
  await setDoctorStatus(doc.id, "inactive");
  await rejects(appts.book(pat, { ...base, date: workday(), time: "10:00" }), "NOT_FOUND", 404);
});

/* ---------- cancelling ---------- */
test("cancel: the patient cancels their own booking and the slot is free for someone else", async () => {
  const doc = await makeDoctor();
  const [p1, p2] = [await makePatient(), await makePatient()];
  const date = workday();
  const a = await appts.book(asPatient(p1), { doctorId: doc.id, date, time: "13:00", type: "Consultation" });
  const cancelled = await appts.cancel(asPatient(p1), a.id);
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.cancelledBy, "patient");
  const again = await appts.book(asPatient(p2), { doctorId: doc.id, date, time: "13:00", type: "Consultation" });
  assert.equal(again.status, "booked");
});

test("cancel: cancelling twice gives 409 INVALID_STATE", async () => {
  const doc = await makeDoctor();
  const pat = await makePatient();
  const a = await appts.book(asPatient(pat), { doctorId: doc.id, date: workday(), time: "14:00", type: "Consultation" });
  await appts.cancel(asPatient(pat), a.id);
  await rejects(appts.cancel(asPatient(pat), a.id), "INVALID_STATE", 409);
});

test("ownership: other patients and other doctors get 404; the owning doctor and any admin can cancel", async () => {
  const [d1, d2] = [await makeDoctor(), await makeDoctor()];
  const [p1, p2] = [await makePatient(), await makePatient()];
  const date = workday();
  const a = await appts.book(asPatient(p1), { doctorId: d1.id, date, time: "09:00", type: "Consultation" });
  await rejects(appts.cancel(asPatient(p2), a.id), "NOT_FOUND", 404);
  await rejects(appts.cancel(asDoctor(d2), a.id), "NOT_FOUND", 404);
  const byDoctor = await appts.cancel(asDoctor(d1), a.id);
  assert.equal(byDoctor.cancelledBy, "doctor");
  const b = await appts.book(asPatient(p1), { doctorId: d1.id, date, time: "09:30", type: "Consultation" });
  assert.equal((await appts.cancel(admin, b.id)).cancelledBy, "admin");
});

test("a patient cannot cancel an appointment that has already started (409 TOO_LATE), a doctor still can", async () => {
  const doc = await makeDoctor();
  const pat = await makePatient();
  const started = await appointmentStore.create({ doctorId: doc.id, patientId: pat.id, date: today(), time: "00:00", endTime: "00:30", type: "Consultation", reason: "" });
  await rejects(appts.cancel(asPatient(pat), started.id), "TOO_LATE", 409);
  assert.equal((await appts.cancel(asDoctor(doc), started.id)).status, "cancelled");
});

/* ---------- lists: each role only sees its own ---------- */
test("lists are scoped by role", async () => {
  const [d1, d2] = [await makeDoctor(), await makeDoctor()];
  const [p1, p2] = [await makePatient(), await makePatient()];
  const date = workday();
  const a1 = await appts.book(asPatient(p1), { doctorId: d1.id, date, time: "09:00", type: "Consultation" });
  const a2 = await appts.book(asPatient(p2), { doctorId: d2.id, date, time: "09:00", type: "Consultation" });
  assert.deepEqual((await appts.listForPatient(p1.id, {})).map((a) => a.id), [a1.id]);
  assert.deepEqual((await appts.listForDoctor(d2.id, {})).map((a) => a.id), [a2.id]);
  const all = (await appts.listAll({})).map((a) => a.id);
  assert.ok(all.includes(a1.id) && all.includes(a2.id));
  assert.deepEqual((await appts.listForPatient(p1.id, { status: "cancelled" })), []);
});

/* ---------- completing ---------- */
test("complete: a future appointment is too early (409 TOO_EARLY); one dated today can be completed once", async () => {
  const doc = await makeDoctor();
  const pat = await makePatient();
  const future = await appts.book(asPatient(pat), { doctorId: doc.id, date: workday(), time: "15:00", type: "Consultation" });
  await rejects(appts.setStatus(asDoctor(doc), future.id, "completed"), "TOO_EARLY", 409);
  const now = await appointmentStore.create({ doctorId: doc.id, patientId: pat.id, date: today(), time: "00:00", endTime: "00:30", type: "Check-up", reason: "" });
  assert.equal((await appts.setStatus(asDoctor(doc), now.id, "completed")).status, "completed");
  await rejects(appts.setStatus(asDoctor(doc), now.id, "completed"), "INVALID_STATE", 409);
});

/* ---------- removing a doctor ---------- */
test("removing a doctor cancels their upcoming bookings and keeps the record", async () => {
  const doc = await makeDoctor();
  const pat = await makePatient();
  const a = await appts.book(asPatient(pat), { doctorId: doc.id, date: workday(), time: "09:00", type: "Consultation" });
  await removeDoctor(doc.id);
  const [row] = await appts.listForPatient(pat.id, {});
  assert.equal(row.id, a.id);
  assert.equal(row.status, "cancelled");
  assert.equal(row.cancelledBy, "admin");
  assert.equal(row.doctorName, null);
});
