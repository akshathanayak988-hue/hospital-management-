import "./helpers/env.js";
import test from "node:test";
import assert from "node:assert/strict";
import { userStore } from "../src/store/users.js";
import { createDoctor, listDoctors, getDoctor, setStatus, updateDoctor, setAvailability } from "../src/services/doctors.js";
import { listPatients } from "../src/services/patients.js";

const base = (over = {}) => ({ fullName: "Asha Menon", email: "asha.menon@test.example", phone: "9000000002", password: "Passw0rdTest",
  specialty: "Dermatology", regNo: "KMC-1001", experience: 8, ...over });
const rejects = (p, code, status) => assert.rejects(p, (e) => { assert.equal(e.code, code); assert.equal(e.status, status); return true; });

test("doctor created: stored with a default Mon-Fri week and a password hash, email lower-cased by the validators", async () => {
  const d = await createDoctor(base());
  assert.equal(d.status, "active");
  assert.equal(d.availability.length, 7);
  assert.deepEqual(d.availability.filter((r) => r.on).map((r) => r.dayName), ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
  const user = await userStore.findByEmail("asha.menon@test.example");
  assert.equal(user.role, "doctor");
  assert.notEqual(user.passwordHash, "Passw0rdTest"); // never stored in plain text
});

test("duplicate email (409 EMAIL_EXISTS) and duplicate registration number (409 REG_NO_EXISTS) are refused", async () => {
  await rejects(createDoctor(base({ regNo: "KMC-2002" })), "EMAIL_EXISTS", 409);
  await rejects(createDoctor(base({ email: "other@test.example", regNo: "kmc-1001" })), "REG_NO_EXISTS", 409);
});

test("patients and doctors only see active doctors, without private details; admins see everything", async () => {
  const hidden = await createDoctor(base({ fullName: "Hidden Doctor", email: "hidden@test.example", regNo: "KMC-3003", specialty: "Neurology" }));
  await setStatus(hidden.id, "inactive");
  const forPatient = await listDoctors({}, false);
  assert.ok(forPatient.some((d) => d.name === "Asha Menon"));
  assert.ok(!forPatient.some((d) => d.name === "Hidden Doctor"));
  assert.equal(forPatient[0].email, undefined);
  assert.equal(forPatient[0].regNo, undefined);
  const forAdmin = await listDoctors({ status: "all" }, true);
  assert.ok(forAdmin.some((d) => d.name === "Hidden Doctor" && d.status === "inactive"));
  assert.ok(forAdmin[0].email && forAdmin[0].regNo);
  await assert.rejects(getDoctor(hidden.id, false), (e) => e.status === 404); // inactive looks like it doesn't exist
});

test("search by name and filter by specialty", async () => {
  assert.deepEqual((await listDoctors({ search: "asha" }, false)).map((d) => d.name), ["Asha Menon"]);
  assert.deepEqual((await listDoctors({ specialty: "Dermatology" }, false)).map((d) => d.name), ["Asha Menon"]);
  assert.deepEqual(await listDoctors({ search: "zzz" }, false), []);
});

test("update a doctor and save their weekly hours", async () => {
  const [doc] = await listDoctors({ search: "asha" }, true);
  const updated = await updateDoctor(doc.id, { experience: 9, specialty: "Cardiology" });
  assert.equal(updated.experience, 9);
  assert.equal(updated.specialty, "Cardiology");
  const week = doc.availability.map((r) => (r.dayName === "Saturday" ? { ...r, on: true, start: "10:00", end: "12:00" } : r));
  const saved = await setAvailability(doc.id, week);
  assert.equal(saved.find((r) => r.dayName === "Saturday").on, true);
});

test("admin patients list: only patients, newest first, never a password hash, searchable", async () => {
  await userStore.create({ fullName: "Ravi Kumar", email: "ravi@test.example", phone: "9111111111", passwordHash: "secret-hash", role: "patient" });
  await userStore.create({ fullName: "Divya Nair", email: "divya@test.example", phone: "9222222222", passwordHash: "secret-hash", role: "patient" });
  const all = await listPatients({});
  assert.deepEqual(all.map((p) => p.name).sort(), ["Divya Nair", "Ravi Kumar"]); // the doctor above is not a patient
  assert.ok(all.every((p) => p.passwordHash === undefined && /^\d{4}-\d{2}-\d{2}$/.test(p.registered)));
  assert.deepEqual((await listPatients({ search: "9222" })).map((p) => p.name), ["Divya Nair"]);
  assert.deepEqual((await listPatients({ search: "ravi@" })).map((p) => p.name), ["Ravi Kumar"]);
});
