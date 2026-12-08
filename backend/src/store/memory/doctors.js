/**
 * DOCTOR PROFILE STORE (swap for your database). A doctor is a user (role "doctor", in the user store,
 * which owns name/email/phone/active) plus a profile here, linked by userId.
 *   get(id) / list() / create(profile) / update(id, patch) / remove(id) / regNoTaken(regNo, exceptId)
 */
const profiles = new Map();

export const memoryDoctorStore = {
  async get(id) { return profiles.get(id) || null; },
  async list() { return [...profiles.values()]; },
  async create(profile) { profiles.set(profile.userId, profile); return profile; },
  async update(id, patch) {
    const cur = profiles.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch };
    profiles.set(id, next);
    return next;
  },
  async remove(id) { profiles.delete(id); },
  async regNoTaken(regNo, exceptId) {
    const n = regNo.toLowerCase();
    return [...profiles.values()].some((p) => p.userId !== exceptId && p.regNo.toLowerCase() === n);
  },
};
