import { userStore } from "../store/users.js";
import { doctorStore } from "../store/doctors.js";
import { appointmentStore } from "../store/appointments.js";
import { hospitalNow } from "../utils/time.js";
import { hashPassword } from "../utils/password.js";
import { HttpError } from "../utils/http.js";
import { DAYS } from "../validators.js";

const defaultAvailability = () => DAYS.map((dayName, i) => ({ dayName, on: i < 5, start: "09:00", end: "17:00" }));
const sortDays = (rows) => [...rows].sort((a, b) => DAYS.indexOf(a.dayName) - DAYS.indexOf(b.dayName));
const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** `full` (admins only) adds the private fields: email, phone and registration number. */
export const toDoctor = (user, profile, full) => ({
  id: user.id,
  name: user.fullName,
  specialty: profile.specialty,
  experience: profile.experience,
  qualification: profile.qualification ?? null,
  consultationFee: profile.consultationFee ?? null,
  status: user.active ? "active" : "inactive",
  availability: profile.availability,
  ...(full ? { email: user.email, phone: user.phone, regNo: profile.regNo } : {}),
});

const emailTaken = () =>
  new HttpError(409, "EMAIL_EXISTS", "An account with this email already exists.", { email: "An account with this email already exists." });

const regNoTakenError = () => {
  const msg = "This registration number is already on file.";
  return new HttpError(409, "REG_NO_EXISTS", msg, { regNo: msg });
};

// A quick check for a friendly error. The database's unique index is the real guard if two requests race.
async function assertRegNoFree(regNo, exceptId) {
  if (await doctorStore.regNoTaken(regNo, exceptId)) throw regNoTakenError();
}

/** Non-admins can only see active doctors; inactive ones look like they don't exist. */
async function load(id, admin) {
  const profile = await doctorStore.get(id);
  const user = profile && (await userStore.findById(id));
  if (!profile || !user || (!admin && !user.active)) throw new HttpError(404, "NOT_FOUND", "Doctor not found.");
  return { user, profile };
}

export async function listDoctors({ search, specialty, status }, admin) {
  const needle = (search || "").toLowerCase();
  const out = [];
  for (const profile of await doctorStore.list()) {
    const user = await userStore.findById(profile.userId);
    if (!user) continue;
    const st = user.active ? "active" : "inactive";
    if (!admin && st !== "active") continue;
    if (admin && status && status !== "all" && st !== status) continue;
    if (specialty && profile.specialty !== specialty) continue;
    if (needle && !user.fullName.toLowerCase().includes(needle)) continue;
    out.push(toDoctor(user, profile, admin));
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getDoctor(id, admin) {
  const { user, profile } = await load(id, admin);
  return toDoctor(user, profile, admin);
}

/** Used by POST /api/doctors and by the dev seed. The email is the doctor's login. */
export async function createDoctor({ password, status = "active", specialty, regNo, experience, qualification, consultationFee, ...account }) {
  if (await userStore.findByEmail(account.email)) throw emailTaken();
  await assertRegNoFree(regNo);
  let user;
  try {
    user = await userStore.create({ ...account, passwordHash: await hashPassword(password), role: "doctor" });
  } catch (e) {
    if (e.code === "DUPLICATE_EMAIL") throw emailTaken();
    throw e;
  }
  if (status === "inactive") user = await userStore.update(user.id, { active: false });
  let profile;
  try {
    profile = await doctorStore.create({ userId: user.id, specialty, regNo, experience, qualification, consultationFee, availability: defaultAvailability() });
  } catch (e) {
    await userStore.remove(user.id).catch(() => {}); // don't leave a doctor login with no profile behind
    if (e.code === "DUPLICATE_REG_NO") throw regNoTakenError();
    throw e;
  }
  return toDoctor(user, profile, true);
}

export async function updateDoctor(id, { fullName, email, phone, specialty, regNo, experience, qualification, consultationFee }) {
  const { user, profile } = await load(id, true);
  if (regNo !== undefined) await assertRegNoFree(regNo, id);
  let nextUser = user;
  const account = defined({ fullName, email, phone });
  if (Object.keys(account).length) {
    try {
      nextUser = await userStore.update(id, account);
    } catch (e) {
      if (e.code === "DUPLICATE_EMAIL") throw emailTaken();
      throw e;
    }
  }
  let nextProfile;
  try {
    nextProfile = await doctorStore.update(id, defined({ specialty, regNo, experience, qualification, consultationFee }));
  } catch (e) {
    if (e.code === "DUPLICATE_REG_NO") throw regNoTakenError();
    throw e;
  }
  return toDoctor(nextUser, nextProfile ?? profile, true);
}

/** Deactivating also blocks the doctor's login, because authenticate() rejects inactive users. */
export async function setStatus(id, status) {
  const { profile } = await load(id, true);
  const user = await userStore.update(id, { active: status === "active" });
  return toDoctor(user, profile, true);
}

export async function removeDoctor(id) {
  await load(id, true);
  // Upcoming booked appointments are cancelled so patients' slots aren't left pointing at nobody.
  // Past ones stay as records (they show "Removed doctor").
  await appointmentStore.cancelBookedForDoctorFrom(id, hospitalNow().date, "admin");
  await doctorStore.remove(id);
  await userStore.remove(id);
}

export async function setAvailability(id, rows) {
  await load(id, true);
  const profile = await doctorStore.update(id, { availability: sortDays(rows) });
  return profile.availability;
}
