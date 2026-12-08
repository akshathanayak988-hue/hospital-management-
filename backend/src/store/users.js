import { config } from "../config.js";
import { memoryUserStore } from "./memory/users.js";

/**
 * Picks where users are kept. With DATABASE_URL (or PGHOST) set, they live in PostgreSQL (./pg/users.js);
 * otherwise in memory, which is only for quick local development (see config.js and docs/database.md).
 * The pg module is loaded on demand, so memory mode never needs the database driver.
 */
export const userStore = config.database.enabled ? (await import("./pg/users.js")).pgUserStore : memoryUserStore;
