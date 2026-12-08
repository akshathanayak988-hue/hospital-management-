import "./helpers/env.js";
import test from "node:test";
import assert from "node:assert/strict";
import { parse, registerSchema, loginSchema, bookSchema, availabilitySchema, appointmentStatusSchema, doctorCreateSchema } from "../src/validators.js";
import { isRealDate, weekdayName, slotTimes, addDays } from "../src/utils/time.js";

const goodUser = { fullName: "Asha Rao", email: "  ASHA@Example.com ", phone: "9876543210", password: "Secret123" };

test("registration: valid input is cleaned (email trimmed and lower-cased)", () => {
  const r = parse(registerSchema, goodUser);
  assert.equal(r.ok, true);
  assert.equal(r.data.email, "asha@example.com");
});

test("registration: a role field is rejected, so nobody can sign up as admin or doctor", () => {
  const r = parse(registerSchema, { ...goodUser, role: "admin" });
  assert.equal(r.ok, false);
  assert.equal(r.fields._form, "Unexpected field in request."); // unknown keys are reported under _form
});

test("registration: weak password, bad phone, bad email and short name each give a field message", () => {
  const r = parse(registerSchema, { fullName: "A", email: "nope", phone: "123", password: "short" });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.fields).sort(), ["email", "fullName", "password", "phone"]);
  assert.equal(parse(registerSchema, { ...goodUser, password: "allletters" }).fields.password, "Include at least one number.");
  assert.equal(parse(registerSchema, { ...goodUser, password: "12345678" }).fields.password, "Include at least one letter.");
});

test("login: needs an email and a password", () => {
  assert.equal(parse(loginSchema, { email: "a@b.co", password: "x" }).ok, true);
  assert.equal(parse(loginSchema, { email: "a@b.co" }).ok, false);
});

test("booking body: visit type defaults to Consultation; bad dates, times and types are rejected", () => {
  const ok = parse(bookSchema, { doctorId: "d1", date: "2026-12-10", time: "09:30" });
  assert.equal(ok.ok, true);
  assert.equal(ok.data.type, "Consultation");
  assert.equal(parse(bookSchema, { doctorId: "d1", date: "2026-02-30", time: "09:30" }).ok, false);
  assert.equal(parse(bookSchema, { doctorId: "d1", date: "2026-12-10", time: "9:30" }).ok, false);
  assert.equal(parse(bookSchema, { doctorId: "d1", date: "2026-12-10", time: "09:30", type: "Surgery" }).ok, false);
  assert.equal(parse(bookSchema, { doctorId: "d1", date: "2026-12-10", time: "09:30", patientId: "someone-else" }).ok, false); // patient is always the signed-in user
});

test("status change: only completed or cancelled can be set (never booked)", () => {
  assert.equal(parse(appointmentStatusSchema, { status: "completed" }).ok, true);
  assert.equal(parse(appointmentStatusSchema, { status: "booked" }).ok, false);
});

test("doctor create: needs a valid specialty, registration number and experience", () => {
  const d = { fullName: "Dr Test", email: "t@x.co", phone: "9000000000", password: "Passw0rd1", specialty: "Cardiology", regNo: "KMC-1", experience: 3 };
  assert.equal(parse(doctorCreateSchema, { ...d, regNo: "KMC-100" }).ok, true);
  assert.equal(parse(doctorCreateSchema, { ...d, regNo: "KMC-100", specialty: "Astrology" }).ok, false);
  assert.equal(parse(doctorCreateSchema, { ...d, regNo: "KMC-100", experience: 61 }).ok, false);
});

test("availability: all 7 days, no duplicates, end after start on working days", () => {
  const week = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((dayName) => ({ dayName, on: true, start: "09:00", end: "17:00" }));
  assert.equal(parse(availabilitySchema, { availability: week }).ok, true);
  assert.equal(parse(availabilitySchema, { availability: week.slice(0, 6) }).ok, false);
  assert.equal(parse(availabilitySchema, { availability: week.map((r, i) => (i === 0 ? { ...r, end: "08:00" } : r)) }).ok, false);
  assert.equal(parse(availabilitySchema, { availability: week.map((r, i) => (i === 0 ? { ...r, on: false, end: "08:00" } : r)) }).ok, true); // a day off may keep odd hours
});

test("date helpers", () => {
  assert.equal(isRealDate("2026-02-30"), false);
  assert.equal(isRealDate("2028-02-29"), true);
  assert.equal(weekdayName("2026-12-07"), "Monday");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.deepEqual(slotTimes({ on: true, start: "09:00", end: "10:30" }, 30), ["09:00", "09:30", "10:00"]);
  assert.deepEqual(slotTimes({ on: false, start: "09:00", end: "17:00" }), []);
});
