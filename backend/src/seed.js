import { randomBytes } from "node:crypto";
import { config } from "./config.js";
import { userStore } from "./store/users.js";
import { passwordSchema } from "./validators.js";
import { hashPassword } from "./utils/password.js";
import { createDoctor } from "./services/doctors.js";

async function ensureAdmin(email, password) {
  if (!email || !password) return;
  email = email.trim().toLowerCase();
  const check = passwordSchema.safeParse(password);
  if (!check.success) throw new Error(`Seed password for ${email}: ${check.error.issues[0].message}`);
  if (await userStore.findByEmail(email)) return;
  await userStore.create({ fullName: "Hospital Administrator", email, phone: "9000000000", passwordHash: await hashPassword(password), role: "admin" });
  console.log(`Seeded admin: ${email}`);
}

async function ensureDoctor(doc) {
  if (await userStore.findByEmail(doc.email)) return;
  await createDoctor(doc);
  console.log(`Seeded doctor: ${doc.email}`);
}

const sample = (fullName, specialty, regNo, experience, status = "active") => ({
  fullName, specialty, regNo, experience, status,
  email: `${fullName.toLowerCase().replace(/[^a-z]+/g, ".")}@medislot.example`,
  phone: "9845000000",
  password: randomBytes(9).toString("base64url") + "a1", // sample doctors have no usable login
});

export async function seed() {
  // Development only: if backend/.env is missing, fall back to the demo logins documented in the README.
  const devDefaults = process.env.NODE_ENV === "development" || !process.env.NODE_ENV;
  if (devDefaults && !process.env.ADMIN_EMAIL && !process.env.ADMIN_PASSWORD) {
    process.env.ADMIN_EMAIL = "admin@medislot.example"; process.env.ADMIN_PASSWORD = "Admin@12345";
    process.env.DOCTOR_EMAIL ||= "doctor@medislot.example"; process.env.DOCTOR_PASSWORD ||= "Doctor@12345";
  }
  await ensureAdmin(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  if (config.isProd) return;
  if (config.database.enabled) return; // with a database, sample data is loaded on purpose: npm run db:seed

  // Development only: a demo doctor you can sign in as, plus sample doctors so the lists aren't empty.
  if (process.env.DOCTOR_EMAIL && process.env.DOCTOR_PASSWORD) {
    await ensureDoctor({
      fullName: "Demo Doctor", email: process.env.DOCTOR_EMAIL.trim().toLowerCase(), phone: "9000000001",
      password: process.env.DOCTOR_PASSWORD, specialty: "General Medicine", regNo: "DEMO-0001", experience: 5,
    });
  }
  for (const d of [
    sample("Meera Rao", "General Medicine", "KMC-48213", 12),
    sample("Anil Kapoor", "Cardiology", "KMC-39120", 18),
    sample("Priya Menon", "Dermatology", "KMC-51877", 7),
    sample("Suresh Bhat", "Orthopaedics", "KMC-30456", 22, "inactive"),
    sample("Nisha Verma", "Paediatrics", "KMC-47002", 9),
  ]) await ensureDoctor(d);
}
