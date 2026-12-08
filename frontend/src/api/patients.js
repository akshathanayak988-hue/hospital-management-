import { api } from "./client";

// Admin only. -> { patients: [{ id, name, email, phone, active, registered }], count }
export const listPatients = () => api("/patients");
