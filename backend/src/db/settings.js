import "dotenv/config";

/**
 * Database settings, read from environment variables only. Nothing here (or anywhere in the source) holds a
 * password or connection string. Set them in backend/.env (never commit it) or in your host's secret settings.
 *
 *   DATABASE_URL   postgres://USER:PASSWORD@HOST:5432/DBNAME   (preferred; URL-encode special characters)
 *   or the standard PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD variables
 *   DB_SSL         false (default) | true (encrypted, certificate verified) | no-verify (encrypted, not verified)
 *   DB_POOL_MAX    maximum connections in the pool (default 10)
 *
 * This file must not import config.js, so the migration and seed commands work without the web server's secrets.
 */
const sslSetting = (process.env.DB_SSL || "false").trim().toLowerCase();

export const databaseSettings = {
  enabled: Boolean(process.env.DATABASE_URL || process.env.PGHOST),
  connectionString: process.env.DATABASE_URL || undefined, // undefined lets the driver read the PG* variables
  ssl: sslSetting === "true" ? { rejectUnauthorized: true } : sslSetting === "no-verify" ? { rejectUnauthorized: false } : false,
  max: Number(process.env.DB_POOL_MAX) || 10,
};
