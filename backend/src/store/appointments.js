import { config } from "../config.js";
import { memoryAppointmentStore } from "./memory/appointments.js";

/** Appointments: PostgreSQL when a database is configured, otherwise memory. See ./users.js. */
export const appointmentStore = config.database.enabled
  ? (await import("./pg/appointments.js")).pgAppointmentStore
  : memoryAppointmentStore;
