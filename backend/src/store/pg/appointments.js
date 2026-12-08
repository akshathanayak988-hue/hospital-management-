import { query, isUuid } from "../../db/pool.js";

/**
 * PostgreSQL appointment store. Same functions and behaviour as ../memory/appointments.js.
 *
 * NO DOUBLE BOOKING is enforced by the database itself (db/migrations/001_create_schema.sql):
 *   appointments_doctor_slot_uq   UNIQUE (doctor_id,  appointment_date, start_time) WHERE status = 'booked'
 *   appointments_patient_slot_uq  UNIQUE (patient_id, appointment_date, start_time) WHERE status = 'booked'
 * create() just INSERTs. If two requests race for one slot, Postgres lets exactly one in and rejects the other
 * with a unique violation, which is translated to code SLOT_TAKEN (or PATIENT_BUSY). There is no
 * "check then insert" gap for anyone to slip through.
 *
 * The app refers to a doctor by USER id; appointments.doctor_id points at doctors.id, so queries join doctors
 * and translate. `doctorId` in the returned appointment is the doctor's user id, or null if the doctor was removed.
 */
const SELECT = `
  SELECT a.id, d.user_id AS doctor_user_id, a.patient_id,
         a.appointment_date, to_char(a.start_time, 'HH24:MI') AS start_time, to_char(a.end_time, 'HH24:MI') AS end_time,
         a.visit_type, a.reason, a.status, a.cancelled_by, a.created_at, a.updated_at
    FROM appointments a LEFT JOIN doctors d ON d.id = a.doctor_id`;

const toAppt = (r) => r && ({
  id: r.id, doctorId: r.doctor_user_id, patientId: r.patient_id,
  date: r.appointment_date, time: r.start_time, endTime: r.end_time,
  type: r.visit_type, reason: r.reason, status: r.status, cancelledBy: r.cancelled_by,
  createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString(),
});

const conflict = (code) => Object.assign(new Error(code), { code });

export const pgAppointmentStore = {
  /** Inserts a "booked" appointment, or throws code SLOT_TAKEN / PATIENT_BUSY / DOCTOR_NOT_FOUND. */
  async create({ doctorId, patientId, date, time, endTime, type, reason }) {
    let id;
    try {
      const { rows } = await query(
        `INSERT INTO appointments (patient_id, doctor_id, appointment_date, start_time, end_time, visit_type, reason)
         SELECT $1::uuid, d.id, $3::date, $4::time, $5::time, $6::text, $7::text FROM doctors d WHERE d.user_id = $2::uuid
         RETURNING id`,
        [patientId, isUuid(doctorId) ? doctorId : null, date, time, endTime, type, reason],
      );
      id = rows[0]?.id;
    } catch (e) {
      if (e.code === "23505" && e.constraint === "appointments_doctor_slot_uq") throw conflict("SLOT_TAKEN");
      if (e.code === "23505" && e.constraint === "appointments_patient_slot_uq") throw conflict("PATIENT_BUSY");
      throw e;
    }
    if (!id) throw conflict("DOCTOR_NOT_FOUND"); // no doctors row matched
    return this.get(id);
  },

  async get(id) {
    if (!isUuid(id)) return null;
    const { rows } = await query(`${SELECT} WHERE a.id = $1`, [id]);
    return toAppt(rows[0]) ?? null;
  },

  /** filter: { doctorId, patientId, status, from, to } (all optional; from/to inclusive YYYY-MM-DD), oldest first. */
  async list({ doctorId, patientId, status, from, to } = {}) {
    if ((doctorId && !isUuid(doctorId)) || (patientId && !isUuid(patientId))) return [];
    const where = []; const params = [];
    const add = (sql, value) => { params.push(value); where.push(sql.replace("?", `$${params.length}`)); };
    if (doctorId) add("d.user_id = ?::uuid", doctorId);
    if (patientId) add("a.patient_id = ?::uuid", patientId);
    if (status) add("a.status = ?::text", status);
    if (from) add("a.appointment_date >= ?::date", from);
    if (to) add("a.appointment_date <= ?::date", to);
    const { rows } = await query(
      `${SELECT} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY a.appointment_date, a.start_time, a.created_at`,
      params,
    );
    return rows.map(toAppt);
  },

  /** Times already booked for a doctor on a date, as a Set of "HH:MM". */
  async bookedTimes(doctorId, date) {
    if (!isUuid(doctorId)) return new Set();
    const { rows } = await query(
      `SELECT to_char(a.start_time, 'HH24:MI') AS t FROM appointments a JOIN doctors d ON d.id = a.doctor_id
        WHERE d.user_id = $1::uuid AND a.appointment_date = $2::date AND a.status = 'booked'`,
      [doctorId, date],
    );
    return new Set(rows.map((r) => r.t));
  },

  /**
   * Moves a BOOKED appointment to `status`, in one UPDATE ... WHERE status = 'booked'. Returns the updated
   * appointment, or null if it isn't booked any more (someone else changed it first). Frees the slot.
   */
  async transition(id, status, patch = {}) {
    if (!isUuid(id)) return null;
    const { rows } = await query(
      `UPDATE appointments SET status = $2::text, cancelled_by = COALESCE($3::text, cancelled_by)
        WHERE id = $1::uuid AND status = 'booked' RETURNING id`,
      [id, status, patch.cancelledBy ?? null],
    );
    return rows[0] ? this.get(id) : null;
  },

  /** Used when a doctor is removed: cancels their booked appointments from `fromDate` on. Returns the count. */
  async cancelBookedForDoctorFrom(doctorId, fromDate, cancelledBy = "admin") {
    if (!isUuid(doctorId)) return 0;
    const { rowCount } = await query(
      `UPDATE appointments a SET status = 'cancelled', cancelled_by = $3::text
         FROM doctors d
        WHERE d.id = a.doctor_id AND d.user_id = $1::uuid AND a.status = 'booked' AND a.appointment_date >= $2::date`,
      [doctorId, fromDate, cancelledBy],
    );
    return rowCount;
  },
};
