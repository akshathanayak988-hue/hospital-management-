import { randomUUID } from "node:crypto";
import { pool, closePool } from "./pool.js";
import { databaseSettings } from "./settings.js";

/**
 * Checks that the database really enforces its rules:  npm run db:verify
 * Everything runs inside one transaction that is ALWAYS rolled back, so it leaves no data behind. It is safe to
 * run against a development database. It proves the schema works as designed on YOUR PostgreSQL.
 */
if (!databaseSettings.enabled) { console.error("No database configured. Set DATABASE_URL in backend/.env."); process.exit(1); }

const results = [];
const client = await pool.connect();
const ok = (name) => results.push({ pass: true, name });
const bad = (name, why) => results.push({ pass: false, name, why });

/** The statement must be rejected with this SQLSTATE (and constraint/index name, when given). */
async function mustFail(name, sql, params, code, constraint) {
  await client.query("SAVEPOINT t");
  try {
    await client.query(sql, params);
    bad(name, "was accepted, but should have been rejected");
  } catch (e) {
    const codes = [].concat(code);
    if (codes.includes(e.code) && (!constraint || e.constraint === constraint)) ok(name);
    else bad(name, `rejected for a different reason: ${e.code} ${e.constraint || ""} ${e.message}`);
  }
  await client.query("ROLLBACK TO SAVEPOINT t");
}
async function mustWork(name, sql, params) {
  await client.query("SAVEPOINT t");
  try { await client.query(sql, params); ok(name); } catch (e) { bad(name, e.message); }
  await client.query("ROLLBACK TO SAVEPOINT t").catch(() => {});
}

const user = async (role) => (await client.query(
  "INSERT INTO users (name, email, phone, password_hash, role) VALUES ($1, $2, '9000000000', 'x', $3) RETURNING id",
  [`Verify ${role}`, `verify-${randomUUID()}@example.invalid`, role])).rows[0].id;
const doctor = async (userId, reg) => (await client.query(
  "INSERT INTO doctors (user_id, specialization, registration_number, experience) VALUES ($1, 'Cardiology', $2, 5) RETURNING id",
  [userId, reg])).rows[0].id;
const APPT = `INSERT INTO appointments (patient_id, doctor_id, appointment_date, start_time, end_time, status)
              VALUES ($1, $2, '2030-01-07', $3, $4, $5)`;

try {
  await client.query("BEGIN");
  const tag = randomUUID().slice(0, 8).toUpperCase();
  const [docUser1, docUser2, patient1, patient2, adminUser] = [await user("doctor"), await user("doctor"), await user("patient"), await user("patient"), await user("admin")];
  const doc1 = await doctor(docUser1, `VER-${tag}-1`);
  const doc2 = await doctor(docUser2, `VER-${tag}-2`);

  // ---- double booking ----
  await client.query(APPT, [patient1, doc1, "10:00", "10:30", "booked"]);
  await mustFail("same doctor, same slot, booked twice -> rejected", APPT, [patient2, doc1, "10:00", "10:30", "booked"], "23505", "appointments_doctor_slot_uq");
  await mustWork("same doctor, different time -> allowed", APPT, [patient2, doc1, "10:30", "11:00", "booked"]);
  await mustWork("different doctor, same time -> allowed", APPT, [patient2, doc2, "10:00", "10:30", "booked"]);
  await mustFail("same patient, two doctors, same time -> rejected", APPT, [patient1, doc2, "10:00", "10:30", "booked"], "23505", "appointments_patient_slot_uq");
  await client.query("UPDATE appointments SET status = 'cancelled', cancelled_by = 'patient' WHERE patient_id = $1 AND start_time = '10:00' AND doctor_id = $2", [patient1, doc1]);
  await mustWork("a cancelled slot can be booked again", APPT, [patient2, doc1, "10:00", "10:30", "booked"]);

  // ---- value rules ----
  await mustFail("end time before start time -> rejected", APPT, [patient1, doc1, "14:00", "13:00", "booked"], "23514");
  await mustFail("unknown status -> rejected", APPT, [patient1, doc1, "15:00", "15:30", "waiting"], "23514");
  await mustFail("unknown role -> rejected", "INSERT INTO users (name, email, phone, password_hash, role) VALUES ('Bad Role', $1, '9000000000', 'x', 'nurse')", [`bad-${randomUUID()}@example.invalid`], "23514");
  await mustFail("duplicate email -> rejected", "INSERT INTO users (name, email, phone, password_hash, role) SELECT 'Dup Email', email, '9000000000', 'x', 'patient' FROM users WHERE id = $1", [patient1], "23505", "users_email_uq");
  await mustFail("email with capital letters -> rejected", "INSERT INTO users (name, email, phone, password_hash, role) VALUES ('Caps Email', $1, '9000000000', 'x', 'patient')", [`Caps-${randomUUID()}@Example.invalid`], "23514");
  await mustFail("duplicate registration number (any capitalisation) -> rejected", "INSERT INTO doctors (user_id, specialization, registration_number, experience) VALUES ($1, 'Cardiology', $2, 1)", [await user("doctor"), `ver-${tag.toLowerCase()}-1`], "23505", "doctors_registration_number_uq");
  await mustFail("negative consultation fee -> rejected", "UPDATE doctors SET consultation_fee = -1 WHERE id = $1", [doc1], "23514");
  await mustFail("booked appointment with no doctor -> rejected", APPT, [patient1, null, "16:00", "16:30", "booked"], "23514");

  // ---- foreign keys and roles ----
  await mustFail("doctor profile for a patient user -> rejected", "INSERT INTO doctors (user_id, specialization, registration_number, experience) VALUES ($1, 'Cardiology', $2, 1)", [patient1, `VER-${tag}-X`], "23503");
  await mustFail("appointment for a doctor as the patient -> rejected", APPT, [docUser1, doc1, "16:00", "16:30", "booked"], "23503");
  await mustFail("appointment for a patient that doesn't exist -> rejected", APPT, [randomUUID(), doc1, "16:00", "16:30", "booked"], "23503");
  await mustFail("appointment for a doctor that doesn't exist -> rejected", APPT, [patient1, randomUUID(), "16:00", "16:30", "booked"], "23503");
  await mustFail("deleting a patient who has appointments -> blocked", "DELETE FROM users WHERE id = $1", [patient2], "23503");

  // ---- availability ----
  await client.query("INSERT INTO doctor_availability (doctor_id, day_of_week, is_available, start_time, end_time) VALUES ($1, 1, true, '09:00', '17:00')", [doc1]);
  await mustFail("same weekday twice for one doctor -> rejected", "INSERT INTO doctor_availability (doctor_id, day_of_week, start_time, end_time) VALUES ($1, 1, '09:00', '12:00')", [doc1], "23505", "doctor_availability_day_uq");
  await mustFail("weekday 8 -> rejected", "INSERT INTO doctor_availability (doctor_id, day_of_week, start_time, end_time) VALUES ($1, 8, '09:00', '12:00')", [doc1], "23514");
  await mustFail("working day that ends before it starts -> rejected", "INSERT INTO doctor_availability (doctor_id, day_of_week, is_available, start_time, end_time) VALUES ($1, 2, true, '17:00', '09:00')", [doc1], "23514");
  await mustWork("day off keeps its hours -> allowed", "INSERT INTO doctor_availability (doctor_id, day_of_week, is_available, start_time, end_time) VALUES ($1, 3, false, '17:00', '09:00')", [doc1]);

  // ---- removing a doctor ----
  await client.query(APPT, [patient1, doc2, "12:00", "12:30", "completed"]);
  await client.query("DELETE FROM users WHERE id = $1", [docUser2]); // cascades: profile, availability
  const gone = await client.query("SELECT (SELECT count(*) FROM doctors WHERE id = $1)::int AS profiles, (SELECT count(*) FROM doctor_availability WHERE doctor_id = $1)::int AS hours", [doc2]);
  const kept = await client.query("SELECT doctor_id FROM appointments WHERE patient_id = $1 AND start_time = '12:00'", [patient1]);
  if (gone.rows[0].profiles === 0 && gone.rows[0].hours === 0 && kept.rows.length === 1 && kept.rows[0].doctor_id === null) ok("removing a doctor deletes the profile and hours, keeps past appointments (no doctor)");
  else bad("removing a doctor deletes the profile and hours, keeps past appointments (no doctor)", JSON.stringify({ ...gone.rows[0], kept: kept.rows }));

  // ---- updated_at ----
  await client.query("UPDATE users SET updated_at = '2000-01-01' WHERE id = $1", [adminUser]);
  await client.query("UPDATE users SET name = 'Verify admin 2' WHERE id = $1", [adminUser]);
  const touched = (await client.query("SELECT updated_at > '2000-01-02' AS moved FROM users WHERE id = $1", [adminUser])).rows[0].moved;
  touched ? ok("updated_at changes on every update") : bad("updated_at changes on every update", "did not change");
} catch (err) {
  bad("verification could not complete", err.message);
} finally {
  await client.query("ROLLBACK").catch(() => {});
  client.release();
  await closePool();
}

for (const r of results) console.log(`${r.pass ? "ok  " : "FAIL"} ${r.name}${r.why ? `\n       ${r.why}` : ""}`);
const failed = results.filter((r) => !r.pass).length;
console.log(failed ? `\n${failed} of ${results.length} checks FAILED.` : `\nAll ${results.length} checks passed. (Nothing was saved.)`);
process.exitCode = failed ? 1 : 0;
