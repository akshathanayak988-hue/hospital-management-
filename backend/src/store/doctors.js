import { config } from "../config.js";
import { memoryDoctorStore } from "./memory/doctors.js";

/** Doctor profiles: PostgreSQL when a database is configured, otherwise memory. See ./users.js. */
export const doctorStore = config.database.enabled ? (await import("./pg/doctors.js")).pgDoctorStore : memoryDoctorStore;
