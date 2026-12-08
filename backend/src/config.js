import "dotenv/config";
import { randomBytes } from "node:crypto";
import { databaseSettings } from "./db/settings.js";

export const config = {
  port: Number(process.env.PORT) || 5000,
  // One or more allowed browser origins, comma separated. In development any localhost / 127.0.0.1 port is also allowed.
  clientOrigins: (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean),
  isProd: process.env.NODE_ENV === "production",
  jwtSecret: process.env.JWT_SECRET || "",
  googleClientId: (process.env.GOOGLE_CLIENT_ID || "").trim(), // enables "Continue with Google" when set
  // "Remember me": stay signed in for 30 days of activity. The cookie is renewed whenever the user returns after a day.
  tokenTtl: "30d",
  cookieMaxAgeMs: 30 * 24 * 60 * 60 * 1000,
  renewAfterSec: 24 * 60 * 60,
  bcryptRounds: 12,

  // Database: from environment variables (see db/settings.js). With none set, data is kept in memory.
  database: databaseSettings,

  // Appointments
  hospitalTz: process.env.HOSPITAL_TZ || "Asia/Kolkata", // dates and times are in this zone, not the server's
  slotMinutes: 30,        // length of one appointment slot
  maxAdvanceDays: 60,     // how far ahead patients can book
  minLeadMinutes: 30,     // a slot that starts sooner than this from now can't be booked
};

if (config.jwtSecret.length < 32) {
  if (config.isProd) throw new Error("JWT_SECRET is missing or shorter than 32 characters. See .env.example.");
  // Development convenience: don't crash when backend/.env is missing (the usual cause of "Can't reach the server").
  // A random secret is used for this run only, so logins are dropped whenever the server restarts.
  config.jwtSecret = randomBytes(48).toString("hex");
  if (process.env.NODE_ENV !== "test") console.warn("JWT_SECRET is not set (or is too short): using a temporary one for this run. Run `npm run setup` to create backend/.env.");
}

if (config.isProd && !config.database.enabled) {
  throw new Error("A database is required in production: set DATABASE_URL (or PGHOST). See .env.example.");
}
