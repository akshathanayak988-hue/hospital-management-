import app from "./app.js";
import { config } from "./config.js";
import { seed } from "./seed.js";

if (config.database.enabled) {
  const { checkDatabase } = await import("./db/pool.js");
  try {
    await checkDatabase();
  } catch (err) {
    console.error(`Cannot start: ${err.message}`);
    process.exit(1);
  }
  console.log("Storage: PostgreSQL");
} else {
  console.warn("Storage: IN MEMORY. Data is lost when the server restarts. Set DATABASE_URL to use PostgreSQL.");
}

await seed();
const server = app.listen(config.port, () => console.log(`API running on http://localhost:${config.port}`));

// Finish in-flight requests, then close database connections.
const shutdown = () => server.close(async () => {
  if (config.database.enabled) await (await import("./db/pool.js")).closePool();
  process.exit(0);
});
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
