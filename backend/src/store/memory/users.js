import { randomUUID } from "node:crypto";

/**
 * USER STORE: swap this file for your database. Keep these functions and their behaviour:
 *   findByEmail(email) / findById(id) -> user | null     (email is already lower-cased)
 *   create(data)  -> user    (throws code "DUPLICATE_EMAIL"; back with a UNIQUE index)
 *   update(id, patch) -> user | null   (same duplicate rule when the email changes)
 *   remove(id)
 *   listByRole(role) -> user[]
 * Currently in memory, so accounts reset when the server restarts.
 */
const byId = new Map();
const idByEmail = new Map();

const duplicate = () => Object.assign(new Error("Email already registered"), { code: "DUPLICATE_EMAIL" });

export const memoryUserStore = {
  async findByEmail(email) {
    const id = idByEmail.get(email);
    return id ? byId.get(id) : null;
  },
  async findById(id) {
    return byId.get(id) || null;
  },
  async create(data) {
    if (idByEmail.has(data.email)) throw duplicate();
    const user = { ...data, id: randomUUID(), active: true, createdAt: new Date().toISOString() };
    byId.set(user.id, user);
    idByEmail.set(user.email, user.id);
    return user;
  },
  async update(id, patch) {
    const cur = byId.get(id);
    if (!cur) return null;
    if (patch.email && patch.email !== cur.email) {
      if (idByEmail.has(patch.email)) throw duplicate();
      idByEmail.delete(cur.email);
      idByEmail.set(patch.email, id);
    }
    const next = { ...cur, ...patch };
    byId.set(id, next);
    return next;
  },
  async listByRole(role) {
    return [...byId.values()].filter((u) => u.role === role);
  },
  async remove(id) {
    const cur = byId.get(id);
    if (!cur) return;
    idByEmail.delete(cur.email);
    byId.delete(id);
  },
};
