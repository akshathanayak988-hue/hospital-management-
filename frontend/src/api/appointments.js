import { api } from "./client";

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : "";
};

// Free and booked times for one doctor on one day (YYYY-MM-DD).  -> { slots: [{ time, endTime, available }], dayOff, slotMinutes }
export const getSlots = (doctorId, date) => api(`/appointments/slots${qs({ doctorId, date })}`);

// Patient books for themselves. 409 with code SLOT_TAKEN means someone else got it first.  -> { appointment }
export const bookAppointment = (body) => api("/appointments", { method: "POST", body });

// Each returns { appointments, count }. Optional params: status, from, to (admin also: doctorId).
export const listPatientAppointments = (params) => api(`/appointments/patient${qs(params)}`); // patient: own
export const listDoctorAppointments = (params) => api(`/appointments/doctor${qs(params)}`);   // doctor: own
export const listAllAppointments = (params) => api(`/appointments${qs(params)}`);             // admin: all

export const cancelAppointment = (id) => api(`/appointments/${encodeURIComponent(id)}/cancel`, { method: "POST" });          // -> { appointment }
export const updateAppointmentStatus = (id, status) =>                                                                        // "completed" | "cancelled"
  api(`/appointments/${encodeURIComponent(id)}/status`, { method: "PATCH", body: { status } });
