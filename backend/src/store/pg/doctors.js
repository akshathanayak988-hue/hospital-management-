import { query, withTransaction, isUuid } from "../../db/pool.js";

/**
 * PostgreSQL doctor-profile store. Same functions as ../memory/doctors.js; the app calls it through ../doctors.js.
 * A doctor is identified by the USER id (doctors.user_id) everywhere in the app and API. The doctors table has its
 * own primary key too; it is used inside the database (for example by appointments), never exposed.
 *
 * Profile shape: { userId, specialty, regNo, experience, qualification, consultationFee, availability }
 * availability: seven rows { dayName, on, start, end }, stored in doctor_availability (day_of_week 1 = Monday).
 */
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const PROFILE_SQL = `SELECT user_id, specialization, registration_number, qualification, experience, consultation_fee FROM doctors`;

const isDuplicateRegNo = (e) => e.code === "23505" && e.constraint === "doctors_registration_number_uq";
const duplicateRegNo = () => Object.assign(new Error("Registration number already on file"), { code: "DUPLICATE_REG_NO" });

/** Seven rows in Monday-to-Sunday order. A missing day (should not happen) shows as a day off. */
function toAvailability(rows) {
  const byDay = new Map(rows.map((r) => [r.day_of_week, r]));
  return DAY_NAMES.map((dayName, i) => {
    const r = byDay.get(i + 1);
    return r ? { dayName, on: r.is_available, start: r.start_time, end: r.end_time } : { dayName, on: false, start: "09:00", end: "17:00" };
  });
}

async function availabilityByUser(userIds) {
  const out = new Map(userIds.map((id) => [id, []]));
  if (!userIds.length) return out;
  const { rows } = await query(
    `SELECT d.user_id, a.day_of_week, a.is_available,
            to_char(a.start_time, 'HH24:MI') AS start_time, to_char(a.end_time, 'HH24:MI') AS end_time
       FROM doctor_availability a JOIN doctors d ON d.id = a.doctor_id
      WHERE d.user_id = ANY($1::uuid[]) ORDER BY d.user_id, a.day_of_week`,
    [userIds],
  );
  for (const r of rows) out.get(r.user_id).push(r);
  return out;
}

const toProfile = (r, availabilityRows) => ({
  userId: r.user_id,
  specialty: r.specialization,
  regNo: r.registration_number,
  qualification: r.qualification,
  experience: r.experience,
  consultationFee: r.consultation_fee === null ? null : Number(r.consultation_fee),
  availability: toAvailability(availabilityRows),
});

/** Writes (or rewrites) all seven days in one statement. */
async function saveAvailability(client, doctorId, rows) {
  await client.query(
    `INSERT INTO doctor_availability (doctor_id, day_of_week, is_available, start_time, end_time)
     SELECT $1::uuid, t.day, t.is_on, t.start_at, t.end_at
       FROM unnest($2::smallint[], $3::boolean[], $4::time[], $5::time[]) AS t(day, is_on, start_at, end_at)
     ON CONFLICT (doctor_id, day_of_week)
     DO UPDATE SET is_available = EXCLUDED.is_available, start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time`,
    [doctorId, rows.map((r) => DAY_NAMES.indexOf(r.dayName) + 1), rows.map((r) => r.on), rows.map((r) => r.start), rows.map((r) => r.end)],
  );
}

// Fields update() can change, as app name -> column.
const UPDATABLE = {
  specialty: "specialization", regNo: "registration_number", experience: "experience",
  qualification: "qualification", consultationFee: "consultation_fee",
};

export const pgDoctorStore = {
  async get(id) {
    if (!isUuid(id)) return null;
    const { rows } = await query(`${PROFILE_SQL} WHERE user_id = $1`, [id]);
    if (!rows[0]) return null;
    return toProfile(rows[0], (await availabilityByUser([id])).get(id));
  },

  async list() {
    const { rows } = await query(PROFILE_SQL);
    const avail = await availabilityByUser(rows.map((r) => r.user_id));
    return rows.map((r) => toProfile(r, avail.get(r.user_id)));
  },

  /** Creates the profile and its seven availability rows together, or neither. */
  async create({ userId, specialty, regNo, experience, qualification = null, consultationFee = null, availability }) {
    try {
      await withTransaction(async (c) => {
        const { rows } = await c.query(
          `INSERT INTO doctors (user_id, specialization, registration_number, qualification, experience, consultation_fee)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [userId, specialty, regNo, qualification, experience, consultationFee],
        );
        await saveAvailability(c, rows[0].id, availability);
      });
    } catch (e) {
      if (isDuplicateRegNo(e)) throw duplicateRegNo();
      throw e;
    }
    return this.get(userId);
  },

  /** Only the keys present in `patch` change. Returns the updated profile, or null if there is no such doctor. */
  async update(id, patch) {
    if (!isUuid(id)) return null;
    try {
      const found = await withTransaction(async (c) => {
        const cur = await c.query("SELECT id FROM doctors WHERE user_id = $1 FOR UPDATE", [id]);
        if (!cur.rows[0]) return false;
        const sets = []; const params = [id];
        for (const [key, column] of Object.entries(UPDATABLE)) {
          if (patch[key] !== undefined) { params.push(patch[key]); sets.push(`${column} = $${params.length}`); }
        }
        if (sets.length) await c.query(`UPDATE doctors SET ${sets.join(", ")} WHERE user_id = $1`, params);
        if (patch.availability) await saveAvailability(c, cur.rows[0].id, patch.availability);
        return true;
      });
      return found ? this.get(id) : null;
    } catch (e) {
      if (isDuplicateRegNo(e)) throw duplicateRegNo();
      throw e;
    }
  },

  /** Deletes the profile and its availability. Past appointments stay, with no doctor attached. */
  async remove(id) {
    if (!isUuid(id)) return;
    await query("DELETE FROM doctors WHERE user_id = $1", [id]);
  },

  async regNoTaken(regNo, exceptId) {
    const { rows } = await query(
      "SELECT 1 FROM doctors WHERE lower(registration_number) = lower($1) AND ($2::uuid IS NULL OR user_id <> $2::uuid) LIMIT 1",
      [regNo, isUuid(exceptId) ? exceptId : null],
    );
    return rows.length > 0;
  },
};
