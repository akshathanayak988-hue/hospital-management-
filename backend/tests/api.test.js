import "./helpers/env.js";
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { addDays, hospitalNow, weekdayName } from "../src/utils/time.js";

/**
 * End-to-end API test over real HTTP: starts the Express app on a free port (in memory mode, so no database is
 * touched) and drives it the way the React frontend does, with a cookie jar per "browser".
 * Run with:  npm run test:api
 */
const { default: app } = await import("../src/app.js");
const { seed } = await import("../src/seed.js");

let server;
let base;
before(async () => {
  await seed(); // admin, demo doctor and sample doctors from the environment set in helpers/env.js
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
});

/** One call() per simulated browser; it remembers the login cookie between requests. */
function browser() {
  let cookie = "";
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const c of setCookies) {
      const pair = c.split(";")[0];
      cookie = pair.endsWith("=") ? "" : pair; // a cleared cookie has an empty value
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
}

const anon = browser();
const p1 = browser();
const p2 = browser();
const doc = browser();
const adm = browser();

const patient1 = { fullName: "Asha Rao", email: "asha@test.example", phone: "9876543210", password: "Secret123" };
const patient2 = { fullName: "Ravi Kumar", email: "ravi@test.example", phone: "9876543211", password: "Secret123" };
const workday = () => { let d = addDays(hospitalNow().date, 7); while (["Saturday", "Sunday"].includes(weekdayName(d))) d = addDays(d, 1); return d; };

test("health check answers without a login", async () => {
  const r = await anon("GET", "/health");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true });
});

test("everything else needs a login (401)", async () => {
  for (const path of ["/doctors", "/appointments/patient", "/auth/me", "/patients"]) {
    const r = await anon("GET", path);
    assert.equal(r.status, 401, path);
    assert.equal(r.body.error.code, "UNAUTHENTICATED", path);
  }
});

test("registration: creates a patient, signs them in, and never returns the password hash", async () => {
  const r = await p1("POST", "/auth/register", patient1);
  assert.equal(r.status, 201);
  assert.equal(r.body.user.role, "patient");
  assert.equal(r.body.user.email, "asha@test.example");
  assert.equal(r.body.user.passwordHash, undefined);
  const me = await p1("GET", "/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.body.user.fullName, "Asha Rao");
});

test("registration: duplicate email (any letter case), role injection and weak input are refused", async () => {
  const dup = await anon("POST", "/auth/register", { ...patient1, email: "ASHA@test.example" });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, "EMAIL_EXISTS");
  const evil = await anon("POST", "/auth/register", { ...patient2, email: "evil@test.example", role: "admin" });
  assert.equal(evil.status, 400);
  assert.equal(evil.body.error.code, "VALIDATION_ERROR");
  const weak = await anon("POST", "/auth/register", { fullName: "A", email: "nope", phone: "123", password: "short" });
  assert.equal(weak.status, 400);
  assert.ok(weak.body.error.fields.password && weak.body.error.fields.phone && weak.body.error.fields.email);
  assert.equal((await p2("POST", "/auth/register", patient2)).status, 201);
});

test("login and logout: wrong credentials give one generic 401; logout ends the session", async () => {
  const wrong = await anon("POST", "/auth/login", { email: "asha@test.example", password: "Wrong1234" });
  const unknown = await anon("POST", "/auth/login", { email: "nobody@test.example", password: "Wrong1234" });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.body.error.message, unknown.body.error.message); // does not reveal which emails exist
  assert.equal((await p1("POST", "/auth/logout")).status, 204);
  assert.equal((await p1("GET", "/auth/me")).status, 401);
  const again = await p1("POST", "/auth/login", { email: "asha@test.example", password: "Secret123" });
  assert.equal(again.status, 200);
  assert.equal((await p1("GET", "/auth/me")).status, 200);
});

test("the demo doctor and the admin can sign in with the role they were created with", async () => {
  const d = await doc("POST", "/auth/login", { email: "doctor@test.example", password: "DoctorPass123" });
  assert.equal(d.status, 200);
  assert.equal(d.body.user.role, "doctor");
  const a = await adm("POST", "/auth/login", { email: "admin@test.example", password: "AdminPass123" });
  assert.equal(a.status, 200);
  assert.equal(a.body.user.role, "admin");
});

test("roles: each role reaches its own area and gets 403 elsewhere", async () => {
  assert.equal((await p1("GET", "/patient/ping")).status, 200);
  for (const path of ["/doctor/ping", "/admin/ping", "/appointments", "/patients"]) {
    const r = await p1("GET", path);
    assert.equal(r.status, 403, `patient on ${path}`);
    assert.equal(r.body.error.code, "FORBIDDEN");
  }
  assert.equal((await doc("GET", "/doctor/ping")).status, 200);
  for (const path of ["/patient/ping", "/admin/ping", "/patients"]) assert.equal((await doc("GET", path)).status, 403, `doctor on ${path}`);
  assert.equal((await adm("GET", "/admin/ping")).status, 200);
  assert.equal((await adm("GET", "/patient/ping")).status, 403);
  assert.equal((await p1("POST", "/doctors", { fullName: "X" })).status, 403);
});

test("admin patients list contains the registered patients and no password hashes", async () => {
  const r = await adm("GET", "/patients");
  assert.equal(r.status, 200);
  const emails = r.body.patients.map((p) => p.email);
  assert.ok(emails.includes("asha@test.example") && emails.includes("ravi@test.example"));
  assert.ok(r.body.patients.every((p) => p.passwordHash === undefined));
  assert.equal((await adm("GET", "/patients?search=ravi")).body.count, 1);
});

test("doctor list: loads for patients, hides inactive doctors and private fields, search and filter work", async () => {
  const r = await p1("GET", "/doctors");
  assert.equal(r.status, 200);
  const names = r.body.doctors.map((d) => d.name);
  assert.ok(names.includes("Meera Rao") && names.includes("Demo Doctor"));
  assert.ok(!names.includes("Suresh Bhat")); // inactive
  assert.equal(r.body.doctors[0].email, undefined);
  assert.equal((await p1("GET", "/doctors?search=meera")).body.count, 1);
  assert.ok((await p1("GET", "/doctors?specialty=Cardiology")).body.doctors.some((d) => d.name === "Anil Kapoor"));
  assert.ok((await p1("GET", "/doctors/specializations")).body.specializations.includes("Cardiology"));
  assert.ok(!(await p1("GET", "/doctors?status=all")).body.doctors.some((d) => d.name === "Suresh Bhat")); // status filter is admin-only
});

let docId;
let apptId;
test("booking: patient sees free slots, books one, and the slot is then taken", async () => {
  docId = (await p1("GET", "/doctors?search=demo")).body.doctors[0].id;
  const date = workday();
  const slots = await p1("GET", `/appointments/slots?doctorId=${docId}&date=${date}`);
  assert.equal(slots.status, 200);
  assert.equal(slots.body.slots.length, 16);
  const booked = await p1("POST", "/appointments", { doctorId: docId, date, time: "10:00", type: "Consultation", reason: "Check-up" });
  assert.equal(booked.status, 201);
  assert.equal(booked.body.appointment.status, "booked");
  assert.equal(booked.body.appointment.patientName, "Asha Rao");
  apptId = booked.body.appointment.id;
  const after = await p1("GET", `/appointments/slots?doctorId=${docId}&date=${date}`);
  assert.equal(after.body.slots.find((s) => s.time === "10:00").available, false);
});

test("duplicate booking is refused (409 SLOT_TAKEN) and a patient id in the body is rejected", async () => {
  const date = workday();
  const dup = await p2("POST", "/appointments", { doctorId: docId, date, time: "10:00", type: "Consultation" });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, "SLOT_TAKEN");
  const forged = await p2("POST", "/appointments", { doctorId: docId, date, time: "10:30", patientId: "someone-else" });
  assert.equal(forged.status, 400);
  assert.equal((await doc("POST", "/appointments", { doctorId: docId, date, time: "11:00" })).status, 403); // only patients book
});

test("dashboards: each role sees the right appointments", async () => {
  assert.equal((await p1("GET", "/appointments/patient")).body.count, 1);
  assert.equal((await p2("GET", "/appointments/patient")).body.count, 0);
  assert.ok((await doc("GET", "/appointments/doctor")).body.appointments.some((a) => a.id === apptId));
  assert.ok((await adm("GET", "/appointments")).body.appointments.some((a) => a.id === apptId));
});

test("cancellation: only the owner (or the doctor or an admin) can cancel, once, and the slot is freed", async () => {
  assert.equal((await p2("POST", `/appointments/${apptId}/cancel`)).status, 404); // someone else's appointment
  const c = await p1("POST", `/appointments/${apptId}/cancel`);
  assert.equal(c.status, 200);
  assert.equal(c.body.appointment.status, "cancelled");
  assert.equal(c.body.appointment.cancelledBy, "patient");
  const twice = await p1("POST", `/appointments/${apptId}/cancel`);
  assert.equal(twice.status, 409);
  assert.equal(twice.body.error.code, "INVALID_STATE");
  const rebook = await p2("POST", "/appointments", { doctorId: docId, date: workday(), time: "10:00", type: "Consultation" });
  assert.equal(rebook.status, 201);
  const id2 = rebook.body.appointment.id;
  assert.equal((await p1("PATCH", `/appointments/${id2}/status`, { status: "cancelled" })).status, 403); // patients use /cancel
  assert.equal((await doc("PATCH", `/appointments/${id2}/status`, { status: "completed" })).body.error.code, "TOO_EARLY");
  const byDoc = await doc("PATCH", `/appointments/${id2}/status`, { status: "cancelled" });
  assert.equal(byDoc.status, 200);
  assert.equal(byDoc.body.appointment.cancelledBy, "doctor");
});

test("admin manages doctors: create, new doctor can sign in, deactivating locks them out at once", async () => {
  const body = { fullName: "New Doctor", email: "new.doctor@test.example", phone: "9333333333", password: "Passw0rd123", specialty: "Neurology", regNo: "KMC-9001", experience: 4 };
  const created = await adm("POST", "/doctors", body);
  assert.equal(created.status, 201);
  assert.equal(created.body.doctor.passwordHash, undefined);
  const newId = created.body.doctor.id;
  const nd = browser();
  assert.equal((await nd("POST", "/auth/login", { email: body.email, password: body.password })).status, 200);
  assert.equal((await adm("PATCH", `/doctors/${newId}/status`, { status: "inactive" })).status, 200);
  assert.equal((await nd("GET", "/auth/me")).status, 401); // existing session stops working immediately
  assert.equal((await p1("GET", `/doctors/${newId}`)).status, 404); // and patients can no longer see the doctor
  const dup = await adm("POST", "/doctors", { ...body, email: "other@test.example" });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, "REG_NO_EXISTS");

  // availability: a doctor may change their own hours, not another doctor's
  const me = (await doc("GET", "/auth/me")).body.user;
  const week = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((dayName) => ({ dayName, on: dayName !== "Sunday", start: "09:00", end: "13:00" }));
  assert.equal((await doc("PUT", `/doctors/${me.id}/availability`, { availability: week })).status, 200);
  assert.equal((await doc("PUT", `/doctors/${newId}/availability`, { availability: week })).status, 403);
  assert.equal((await p1("PUT", `/doctors/${me.id}/availability`, { availability: week })).status, 403);
});
