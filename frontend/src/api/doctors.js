import { useEffect, useState } from "react";
import { api } from "./client";

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const listDoctors = (params) => api(`/doctors${qs(params)}`);          // { doctors, count }
export const getDoctor = (id) => api(`/doctors/${encodeURIComponent(id)}`);   // { doctor }
export const createDoctor = (body) => api("/doctors", { method: "POST", body });
export const updateDoctor = (id, body) => api(`/doctors/${id}`, { method: "PATCH", body });
export const setDoctorStatus = (id, status) => api(`/doctors/${id}/status`, { method: "PATCH", body: { status } });
export const deleteDoctor = (id) => api(`/doctors/${id}`, { method: "DELETE" });
export const saveAvailability = (id, availability) => api(`/doctors/${id}/availability`, { method: "PUT", body: { availability } });

/** Specialty list comes from the server so filters and forms never drift from validation. */
export function useSpecializations() {
  const [list, setList] = useState([]);
  useEffect(() => {
    api("/doctors/specializations").then((d) => setList(d.specializations)).catch(() => {});
  }, []);
  return list;
}
