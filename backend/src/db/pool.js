import pg from "pg";
import { databaseSettings } from "./settings.js";

// DATE columns come back as plain "YYYY-MM-DD" strings (not JS Dates), so time zones can never shift a day.
pg.types.setTypeParser(1082, (value) => value);

export const pool = new pg.Pool({
  connectionString: databaseSettings.connectionString, // or the PG* variables when this is undefined
  ssl: databaseSettings.ssl,
  max: databaseSettings.max,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});
// An idle connection can drop (database restart, network). Log it without crashing; the pool reconnects on demand.
pool.on("error", (err) => console.error("Database connection error:", err.message));

export const query = (text, params) => pool.query(text, params);

/** Runs fn(client) inside BEGIN ... COMMIT, and rolls back if it throws. */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export const closePool = () => pool.end();

/** Used at startup: fails with a clear message if the database is unreachable or hasn't been migrated. */
export async function checkDatabase() {
  const { rows } = await pool.query("SELECT to_regclass('public.users') AS users, to_regclass('public.appointments') AS appointments");
  if (!rows[0].users || !rows[0].appointments) {
    throw new Error("The database is reachable but not set up yet. Run:  npm run db:migrate");
  }
}

/** Postgres rejects a malformed uuid with an error, so ids that come from a URL are checked first. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === "string" && UUID.test(v);
