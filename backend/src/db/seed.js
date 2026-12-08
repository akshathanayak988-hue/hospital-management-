import bcrypt from "bcryptjs";
import { pool, closePool, withTransaction } from "./pool.js";
import { databaseSettings } from "./settings.js";

/**
 * Loads sample data for development and testing:  npm run db:seed
 *   1 admin, 6 doctors (one inactive) with weekly hours, 4 patients, and 9 appointments around today.
 * Safe to run again: existing accounts are kept, and appointments are only added if none exist for the sample
 * patients. Never runs in production. Every sample account signs in with the SEED_PASSWORD you set in backend/.env
 * (it is hashed here; no password is stored in this file).
 */
if (process.env.NODE_ENV === "production") { console.error("Refusing to load sample data in production."); process.exit(1); }
if (!databaseSettings.enabled) { console.error("No database configured. Set DATABASE_URL in backend/.env."); process.exit(1); }

const password = process.env.SEED_PASSWORD || "";
if (password.length < 8 || password.length > 72 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
  console.error("Set SEED_PASSWORD in backend/.env: 8 to 72 characters with at least one letter and one number.");
  process.exit(1);
}

/* ---------- dates, in the hospital's time zone ---------- */
const TZ = process.env.HOSPITAL_TZ || "Asia/Kolkata";
const pad = (n) => String(n).padStart(2, "0");
const todayParts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
  .formatToParts(new Date()).map((p) => [p.type, p.value]));
const addDays = (n) => {
  const d = new Date(Date.UTC(+todayParts.year, +todayParts.month - 1, +todayParts.day + n));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const isoDow = (iso) => ((new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7) + 1; // 1 = Monday ... 7 = Sunday
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/* ---------- sample people ---------- */
const email = (name, domain) => `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@${domain}`;
const D = (name, specialization, reg, qualification, years, fee, days, start, end, active = true) =>
  ({ name, email: email(name, "medislot.example"), phone: "9845000000", specialization, reg, qualification, years, fee, days, start, end, active });
const DOCTORS = [
  D("Meera Rao", "General Medicine", "KMC-48213", "MBBS, MD (General Medicine)", 12, 500, [1, 2, 3, 4, 5], "09:00", "17:00"),
  D("Anil Kapoor", "Cardiology", "KMC-39120", "MBBS, MD, DM (Cardiology)", 18, 1200, [1, 2, 3, 4, 5], "10:00", "16:00"),
  D("Priya Menon", "Dermatology", "KMC-51877", "MBBS, MD (Dermatology)", 7, 800, [1, 3, 5], "09:30", "13:30"),
  D("Suresh Bhat", "Orthopaedics", "KMC-30456", "MBBS, MS (Orthopaedics)", 22, 1000, [2, 3, 4, 5, 6], "09:00", "15:00", false),
  D("Nisha Verma", "Paediatrics", "KMC-47002", "MBBS, DCH", 9, 600, [1, 2, 3, 4, 5, 6], "09:00", "13:00"),
  D("Rahul Shetty", "Neurology", "KMC-52311", "MBBS, MD, DM (Neurology)", 14, 1500, [2, 4], "11:00", "17:00"),
];
const PATIENTS = ["Asha Pai", "Ravi Kumar", "Divya Nair", "Karthik Hegde"].map((name, i) =>
  ({ name, email: email(name, "patients.example"), phone: `98450000${pad(11 + i)}` }));
const ADMIN = { name: "Hospital Administrator", email: (process.env.ADMIN_EMAIL || "admin@medislot.example").trim().toLowerCase(), phone: "9000000000" };

/* ---------- sample appointments ---------- */
// back/ahead = days from today; the date moves to the doctor's next/previous working day; slot = which 30-minute slot of the day.
const APPTS = [
  { p: 0, d: 0, back: 7, slot: 2, status: "completed", type: "Check-up", reason: "Annual health check" },
  { p: 1, d: 1, back: 10, slot: 1, status: "completed", type: "Consultation", reason: "Follow-up on blood pressure readings" },
  { p: 2, d: 4, back: 5, slot: 3, status: "completed", type: "Check-up", reason: "Child immunisation review" },
  { p: 3, d: 0, ahead: 3, slot: 4, status: "cancelled", cancelledBy: "patient", type: "Consultation", reason: "Seasonal allergies" },
  { p: 0, d: 1, ahead: 2, slot: 0, status: "booked", type: "Follow-up", reason: "" },
  { p: 1, d: 0, ahead: 2, slot: 5, status: "booked", type: "Consultation", reason: "Persistent cough" },
  { p: 2, d: 2, ahead: 4, slot: 1, status: "booked", type: "Consultation", reason: "Skin rash" },
  { p: 3, d: 4, ahead: 5, slot: 2, status: "booked", type: "Check-up", reason: "" },
  { p: 0, d: 5, ahead: 6, slot: 3, status: "booked", type: "Consultation", reason: "Recurring headaches" },
];
function workingDate(doc, { back, ahead }) {
  const step = back ? -1 : 1;
  let n = back ?? ahead;
  for (let i = 0; i < 14; i++, n += step) if (doc.days.includes(isoDow(addDays(n)))) return addDays(n);
  throw new Error(`No working day found for ${doc.name}`);
}

/* ---------- load ---------- */
const hash = await bcrypt.hash(password, 12);

async function ensureUser(c, u, role, active = true) {
  const ins = await c.query(
    `INSERT INTO users (name, email, phone, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (email) DO NOTHING RETURNING id`, [u.name, u.email, u.phone, hash, role, active]);
  if (ins.rows[0]) return { id: ins.rows[0].id, created: true };
  return { id: (await c.query("SELECT id FROM users WHERE email = $1", [u.email])).rows[0].id, created: false };
}

try {
  const summary = await withTransaction(async (c) => {
    let newUsers = 0;
    const count = (r) => { if (r.created) newUsers++; return r.id; };
    await ensureUser(c, ADMIN, "admin").then(count);

    const doctorIds = [];
    for (const d of DOCTORS) {
      const userId = count(await ensureUser(c, d, "doctor", d.active));
      const ins = await c.query(
        `INSERT INTO doctors (user_id, specialization, registration_number, qualification, experience, consultation_fee)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (user_id) DO NOTHING RETURNING id`,
        [userId, d.specialization, d.reg, d.qualification, d.years, d.fee]);
      const doctorId = ins.rows[0]?.id ?? (await c.query("SELECT id FROM doctors WHERE user_id = $1", [userId])).rows[0].id;
      for (let dow = 1; dow <= 7; dow++) {
        await c.query(
          `INSERT INTO doctor_availability (doctor_id, day_of_week, is_available, start_time, end_time)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT (doctor_id, day_of_week) DO NOTHING`,
          [doctorId, dow, d.days.includes(dow), d.start, d.end]);
      }
      doctorIds.push(doctorId);
    }

    const patientIds = [];
    for (const p of PATIENTS) patientIds.push(count(await ensureUser(c, p, "patient")));

    const existing = await c.query("SELECT count(*)::int AS n FROM appointments WHERE patient_id = ANY($1::uuid[])", [patientIds]);
    let newAppts = 0;
    if (existing.rows[0].n === 0) {
      for (const a of APPTS) {
        const doc = DOCTORS[a.d];
        const date = workingDate(doc, a);
        const start = fromMin(toMin(doc.start) + a.slot * 30);
        await c.query(
          `INSERT INTO appointments (patient_id, doctor_id, appointment_date, start_time, end_time, status, visit_type, reason, cancelled_by)
           VALUES ($1, $2, $3::date, $4::time, $5::time, $6, $7, $8, $9)`,
          [patientIds[a.p], doctorIds[a.d], date, start, fromMin(toMin(start) + 30), a.status, a.type, a.reason, a.cancelledBy ?? null]);
        newAppts++;
      }
    }
    return { newUsers, newAppts };
  });

  console.log(`Sample data loaded: ${summary.newUsers} new account(s), ${summary.newAppts} new appointment(s).`);
  console.log("\nSign in with the SEED_PASSWORD from backend/.env:");
  console.log(`  admin    ${ADMIN.email}`);
  DOCTORS.forEach((d) => console.log(`  doctor   ${d.email}${d.active ? "" : "  (inactive: cannot sign in)"}`));
  PATIENTS.forEach((p) => console.log(`  patient  ${p.email}`));
} catch (err) {
  console.error(`Seeding failed and was rolled back: ${err.message}`);
  process.exitCode = 1;
} finally {
  await closePool();
}
