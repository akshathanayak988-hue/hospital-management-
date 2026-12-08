import { query, isUuid } from "../../db/pool.js";

/**
 * PostgreSQL user store. Same functions and behaviour as ../memory/users.js; the app calls it through ../users.js.
 *   findByEmail(email) / findById(id) -> user | null
 *   create(data) -> user            (throws code "DUPLICATE_EMAIL")
 *   update(id, patch) -> user | null (same duplicate rule when the email changes)
 *   remove(id)
 *   listByRole(role) -> user[]
 * The app's field names map to columns: fullName -> name, passwordHash -> password_hash, active -> is_active.
 */
const COLS = "id, name, email, phone, password_hash, role, is_active, created_at";

const toUser = (r) => r && ({
  id: r.id, fullName: r.name, email: r.email, phone: r.phone, passwordHash: r.password_hash,
  role: r.role, active: r.is_active, createdAt: r.created_at.toISOString(),
});

const duplicate = () => Object.assign(new Error("Email already registered"), { code: "DUPLICATE_EMAIL" });
const isDuplicateEmail = (e) => e.code === "23505" && e.constraint === "users_email_uq";

// Only these can be changed through update(); anything else in a patch is ignored.
const UPDATABLE = { fullName: "name", email: "email", phone: "phone", passwordHash: "password_hash", active: "is_active" };

export const pgUserStore = {
  async findByEmail(email) {
    const { rows } = await query(`SELECT ${COLS} FROM users WHERE email = $1`, [email]);
    return toUser(rows[0]) ?? null;
  },
  async findById(id) {
    if (!isUuid(id)) return null;
    const { rows } = await query(`SELECT ${COLS} FROM users WHERE id = $1`, [id]);
    return toUser(rows[0]) ?? null;
  },
  async create({ fullName, email, phone, passwordHash, role }) {
    try {
      const { rows } = await query(
        `INSERT INTO users (name, email, phone, password_hash, role) VALUES ($1, $2, $3, $4, $5) RETURNING ${COLS}`,
        [fullName, email, phone, passwordHash, role],
      );
      return toUser(rows[0]);
    } catch (e) {
      if (isDuplicateEmail(e)) throw duplicate();
      throw e;
    }
  },
  async update(id, patch) {
    if (!isUuid(id)) return null;
    const sets = []; const params = [id];
    for (const [key, column] of Object.entries(UPDATABLE)) {
      if (patch[key] !== undefined) { params.push(patch[key]); sets.push(`${column} = $${params.length}`); }
    }
    if (!sets.length) return this.findById(id);
    try {
      const { rows } = await query(`UPDATE users SET ${sets.join(", ")} WHERE id = $1 RETURNING ${COLS}`, params);
      return toUser(rows[0]) ?? null;
    } catch (e) {
      if (isDuplicateEmail(e)) throw duplicate();
      throw e;
    }
  },
  async listByRole(role) {
    const { rows } = await query(`SELECT ${COLS} FROM users WHERE role = $1 ORDER BY created_at DESC`, [role]);
    return rows.map(toUser);
  },
  async remove(id) {
    if (!isUuid(id)) return;
    await query("DELETE FROM users WHERE id = $1", [id]);
  },
};
