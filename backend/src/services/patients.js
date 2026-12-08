import { userStore } from "../store/users.js";
import { hospitalNow } from "../utils/time.js";

/** Admin only. Every registered patient, newest first. The password hash is never included. */
export async function listPatients({ search } = {}) {
  const needle = (search || "").toLowerCase();
  const rows = await userStore.listByRole("patient");
  return rows
    .filter((u) => !needle || `${u.fullName} ${u.email} ${u.phone}`.toLowerCase().includes(needle))
    .map((u) => ({
      id: u.id,
      name: u.fullName,
      email: u.email,
      phone: u.phone,
      active: u.active,
      registered: hospitalNow(new Date(u.createdAt)).date, // the date in the hospital's time zone
    }))
    .sort((a, b) => b.registered.localeCompare(a.registered) || a.name.localeCompare(b.name));
}
