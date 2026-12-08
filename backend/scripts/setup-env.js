/**
 * Creates the .env files for a quick local run, so you don't have to write them by hand:
 *
 *   npm run setup                                  in-memory demo (no database; data is lost when the server stops)
 *   npm run setup -- docker                        PostgreSQL in Docker: also writes the root .env used by docker compose
 *   npm run setup -- postgres://USER:PASS@HOST:5432/DB   use a PostgreSQL you already have
 *
 * It never overwrites a file that already exists. The passwords below are for a LOCAL DEMO ONLY: change them
 * (and never deploy with them). The JWT secret is random and different every time.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const files = {
  backend: path.resolve(here, "../.env"),
  frontend: path.resolve(here, "../../frontend/.env"),
  root: path.resolve(here, "../../.env"),
};

const arg = process.argv[2];
let databaseUrl = "";
let rootEnv = null;
if (arg === "docker") {
  // If the root .env already exists, reuse its password so DATABASE_URL always matches what docker compose uses.
  const existing = existsSync(files.root) ? readFileSync(files.root, "utf8").match(/^POSTGRES_PASSWORD=(\S+)/m)?.[1] : null;
  const pw = existing || randomBytes(12).toString("hex"); // letters and digits only, so it is safe inside a URL
  rootEnv = `POSTGRES_USER=medislot\nPOSTGRES_DB=medislot\nPOSTGRES_PASSWORD=${pw}\n`;
  databaseUrl = `postgres://medislot:${pw}@localhost:5432/medislot`;
  if (existsSync(files.backend)) console.log("note     backend/.env already exists: make sure its DATABASE_URL uses the POSTGRES_PASSWORD from the root .env");
} else if (arg) {
  if (!/^postgres(ql)?:\/\//.test(arg)) {
    console.error("The database address must start with postgres://  (or use: docker, or no argument for the in-memory demo).");
    process.exit(1);
  }
  databaseUrl = arg;
}

const backendEnv = `PORT=5000
CLIENT_ORIGIN=http://localhost:5173
NODE_ENV=development
JWT_SECRET=${randomBytes(48).toString("hex")}

# Demo logins (LOCAL DEMO ONLY: change these)
ADMIN_EMAIL=admin@medislot.example
ADMIN_PASSWORD=Admin@12345
DOCTOR_EMAIL=doctor@medislot.example
DOCTOR_PASSWORD=Doctor@12345
HOSPITAL_TZ=Asia/Kolkata

# Optional: Google sign-in (see .env.example). Empty = button hidden.
GOOGLE_CLIENT_ID=

# Empty = in-memory data (lost on restart). Set = PostgreSQL.
DATABASE_URL=${databaseUrl}
DB_SSL=false
DB_POOL_MAX=10
# Password for every sample account created by: npm run db:seed
SEED_PASSWORD=Cedar@12345
`;

function write(file, content, label) {
  if (existsSync(file)) return console.log(`kept     ${label} (already exists, not changed)`);
  writeFileSync(file, content);
  console.log(`created  ${label}`);
}
write(files.backend, backendEnv, "backend/.env");
write(files.frontend, "VITE_API_URL=\n", "frontend/.env");
if (rootEnv) write(files.root, rootEnv, ".env (for docker compose)");

console.log(databaseUrl
  ? "\nMode: PostgreSQL. Next: (docker compose up -d), npm run db:migrate, npm run db:seed, npm run dev"
  : "\nMode: in-memory demo. Next: npm run dev");
