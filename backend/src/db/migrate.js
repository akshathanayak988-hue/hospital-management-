import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pool, closePool } from "./pool.js";
import { databaseSettings } from "./settings.js";

/**
 * Applies the SQL files in db/migrations in name order, each inside its own transaction, and records them in
 * schema_migrations so each runs once.
 *   npm run db:migrate     apply anything new
 *   npm run db:status      list applied and pending migrations
 *   npm run db:reset       (development only) drop every table, then migrate again; needs --yes
 * To change the schema later, add a new file (002_..., 003_...). Never edit one that has already been applied.
 */
const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "db", "migrations");
const LOCK_ID = 727274; // arbitrary; stops two processes migrating at once

const files = () => readdirSync(DIR).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
const checksum = (sql) => createHash("sha256").update(sql).digest("hex");

async function ensureTable(client) {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
}

async function status(client) {
  await ensureTable(client);
  const { rows } = await client.query("SELECT version, checksum FROM schema_migrations");
  const applied = new Map(rows.map((r) => [r.version, r.checksum]));
  return files().map((f) => ({ file: f, applied: applied.has(f), changed: applied.has(f) && applied.get(f) !== checksum(readFileSync(join(DIR, f), "utf8")) }));
}

async function up(client) {
  let ran = 0;
  for (const m of await status(client)) {
    if (m.changed) throw new Error(`${m.file} was edited after it was applied. Add a new migration instead of changing an old one.`);
    if (m.applied) continue;
    const sql = readFileSync(join(DIR, m.file), "utf8");
    console.log(`Applying ${m.file} ...`);
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)", [m.file, checksum(sql)]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw new Error(`${m.file} failed and was rolled back: ${err.message}`);
    }
    ran++;
  }
  console.log(ran ? `Done. Applied ${ran} migration(s).` : "Database is up to date.");
}

async function reset(client) {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to reset a production database.");
  if (!process.argv.includes("--yes")) throw new Error("This deletes ALL data. Re-run as:  npm run db:reset -- --yes");
  await client.query("DROP TABLE IF EXISTS appointments, doctor_availability, doctors, users, schema_migrations CASCADE");
  await client.query("DROP FUNCTION IF EXISTS set_updated_at()");
  console.log("Dropped all tables.");
  await up(client);
}

const command = process.argv[2] || "up";
if (!databaseSettings.enabled) {
  console.error("No database configured. Set DATABASE_URL (or PGHOST, PGUSER, PGPASSWORD, PGDATABASE) in backend/.env.");
  process.exit(1);
}
const client = await pool.connect();
try {
  await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
  if (command === "status") {
    for (const m of await status(client)) console.log(`${m.applied ? "applied " : "pending "} ${m.file}${m.changed ? "  (EDITED after applying!)" : ""}`);
  } else if (command === "reset") await reset(client);
  else if (command === "up") await up(client);
  else throw new Error(`Unknown command "${command}". Use: up, status or reset.`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]).catch(() => {});
  client.release();
  await closePool();
}
