import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import * as doctorsApi from "../api/doctors";
import * as appointmentsApi from "../api/appointments";
import * as patientsApi from "../api/patients";
import { Icon, Logo, Empty, Skeleton, Section, SearchBox, Select, fmtTime, baseCss } from "../components/ui";

/**
 * MediSlot Hospital: Admin Dashboard.
 *
 * Uses the same design system as DoctorDashboard.jsx:
 * navy #12304A, teal #0E7C86, page #F4F6F8, 4px radius, 1px borders, tables for data.
 *
 * Doctors, doctor availability, appointments, patients and sign-in all use the real APIs
 * (../api/doctors.js, ../api/appointments.js, ../api/patients.js).
 * Route: <Route path="/admin/dashboard" element={<ProtectedRoute roles={["admin"]}><AdminDashboard /></ProtectedRoute>} />
 */

/* ---------- Helpers ---------- */

const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const day = (o = 0) => { const d = new Date(); d.setDate(d.getDate() + o); return ymd(d); };

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Everything on this dashboard comes from the API.
const loadAll = async () => {
  const [{ doctors }, { appointments }, { patients }] = await Promise.all([
    doctorsApi.listDoctors(), appointmentsApi.listAllAppointments(), patientsApi.listPatients(), wait(300),
  ]);
  return { doctors, patients, appts: appointments };
};

/* ---------- Shared bits ---------- */
const STATUS = {
  booked: ["Booked", "#B54708"], completed: ["Completed", "#067647"], cancelled: ["Cancelled", "#B42318"],
  active: ["Active", "#067647"], inactive: ["Inactive", "#5B6B7A"],
};
const Tag = ({ status }) => (
  <span className="cw-status"><i style={{ background: STATUS[status][1] }} />{STATUS[status][0]}</span>
);
const fmtDate = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const fmtDay = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const docLabel = (a) => (a.doctorName ? "Dr. " + a.doctorName : "Removed doctor");
const patLabel = (a) => a.patientName || "Unknown patient";

function ConfirmDialog({ title, text, confirmLabel, danger, onConfirm, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="cw-overlay" onClick={onClose}>
      <div className="cw-dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-h" onClick={(e) => e.stopPropagation()}>
        <h3 id="dlg-h">{title}</h3><p>{text}</p>
        <div className="cw-dialog-actions">
          <button ref={ref} className="cw-btn" onClick={onClose}>Go back</button>
          <button className={"cw-btn " + (danger ? "cw-btn-dangersolid" : "cw-btn-primary")} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Tables ---------- */
function AppointmentsTable({ rows, onCancel, onComplete, busyId, showDate = true }) {
  const today = day(0);
  const actions = !!(onCancel || onComplete);
  return (
    <div className="cw-tablewrap">
      <table className="cw-table">
        <thead><tr>
          {showDate && <th scope="col">Date</th>}<th scope="col">Time</th><th scope="col">Patient</th>
          <th scope="col">Doctor</th><th scope="col" className="hide-sm">Visit</th><th scope="col">Status</th>
          {actions && <th scope="col" className="right">Actions</th>}
        </tr></thead>
        <tbody>
          {rows.map((a) => {
            const tooEarly = a.date > today; // the server enforces this too
            return (
              <tr key={a.id}>
                {showDate && <td className="nowrap">{fmtDay(a.date)}</td>}
                <td className="nowrap">{fmtTime(a.time)}</td>
                <td><div className="strong">{patLabel(a)}</div>{a.patientPhone && <div className="muted small">{a.patientPhone}</div>}</td>
                <td>{docLabel(a)}</td>
                <td className="hide-sm"><div>{a.type}</div>{a.reason && <div className="muted small">{a.reason}</div>}</td>
                <td><Tag status={a.status} /></td>
                {actions && (
                  <td className="right nowrap">
                    {a.status === "booked" ? (
                      <>
                        {onComplete && (
                          <button className="cw-btn" disabled={busyId === a.id || tooEarly} onClick={() => onComplete(a)}
                            title={tooEarly ? "Can be completed on the day of the appointment." : undefined}>
                            <Icon name="check" size={15} /> Complete
                          </button>
                        )}{" "}
                        {onCancel && <button className="cw-btn cw-btn-danger" disabled={busyId === a.id} onClick={() => onCancel(a)}><Icon name="x" size={15} /> Cancel</button>}
                      </>
                    ) : <span className="muted small">No actions</span>}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const FormField = ({ k, label, hint, errors, children }) => (
  <div className="cw-field">
    <label htmlFor={"f-" + k}>{label}</label>
    {children}
    {hint && !errors[k] && <p className="muted small" id={"h-" + k}>{hint}</p>}
    {errors[k] && <p className="cw-error small" id={"e-" + k}>{errors[k]}</p>}
  </div>
);

/* ---------- Doctor form ---------- */
function DoctorForm({ initial, specialties, serverErrors, onSave, onCancel, saving }) {
  const editing = !!initial;
  const [v, setV] = useState(initial ? { ...initial } : { name: "", specialty: "", email: "", phone: "", regNo: "", experience: "", password: "", status: "active" });
  const [errors, setErrors] = useState({});
  const shown = { ...errors, ...(serverErrors || {}) }; // server messages (duplicate email etc.) show on top of client checks
  const set = (k, val) => setV((p) => ({ ...p, [k]: val }));

  const validate = () => {
    const e = {};
    if (!v.name.trim()) e.name = "Enter the doctor's full name.";
    if (!v.specialty) e.specialty = "Choose a specialty.";
    if (!/^\S+@\S+\.\S+$/.test(v.email)) e.email = "Enter a valid email address.";
    if (!/^\d{10}$/.test(v.phone)) e.phone = "Enter a 10-digit phone number.";
    if (v.regNo.trim().length < 3) e.regNo = "Enter the medical registration number.";
    const x = Number(v.experience);
    if (v.experience === "" || !Number.isInteger(x) || x < 0 || x > 60) e.experience = "Enter years of experience (0 to 60).";
    if (!editing) {
      if (v.password.length < 8) e.password = "Use at least 8 characters.";
      else if (!/[A-Za-z]/.test(v.password) || !/\d/.test(v.password)) e.password = "Include at least one letter and one number.";
    }
    return e;
  };
  const submit = (ev) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length === 0) onSave({ ...v, name: v.name.trim(), email: v.email.trim(), regNo: v.regNo.trim(), experience: Number(v.experience) });
  };
  const common = (k) => ({ id: "f-" + k, value: v[k] ?? "", "aria-invalid": !!shown[k], "aria-describedby": shown[k] ? "e-" + k : undefined, onChange: (e) => set(k, e.target.value) });

  return (
    <Section id="form-h" title={editing ? "Edit doctor details" : "Add doctor"}
      action={<button className="cw-link" onClick={onCancel}><Icon name="back" size={14} /> Back to doctors</button>}>
      <form className="cw-form" onSubmit={submit} noValidate>
        <div className="cw-formgrid">
          <FormField errors={shown} k="name" label="Full name"><input type="text" autoComplete="off" {...common("name")} /></FormField>
          <FormField errors={shown} k="specialty" label="Specialty">
            <select {...common("specialty")}><option value="">Select specialty</option>{specialties.map((s) => <option key={s}>{s}</option>)}</select>
          </FormField>
          <FormField errors={shown} k="email" label="Work email" hint="The doctor signs in with this email."><input type="email" {...common("email")} /></FormField>
          <FormField errors={shown} k="phone" label="Phone number" hint="10 digits, no country code."><input type="tel" inputMode="numeric" maxLength={10} {...common("phone")} /></FormField>
          <FormField errors={shown} k="regNo" label="Medical registration number"><input type="text" {...common("regNo")} /></FormField>
          <FormField errors={shown} k="experience" label="Years of experience"><input type="number" min="0" max="60" {...common("experience")} /></FormField>
          {!editing && (
            <>
              <FormField errors={shown} k="password" label="Temporary password" hint="Share it with the doctor. At least 8 characters, with a letter and a number.">
                <input type="text" autoComplete="off" {...common("password")} />
              </FormField>
              <FormField errors={shown} k="status" label="Account status" hint="Inactive doctors cannot sign in or receive bookings.">
                <select {...common("status")}><option value="active">Active</option><option value="inactive">Inactive</option></select>
              </FormField>
            </>
          )}
        </div>
        <div className="cw-formbar">
          <button type="button" className="cw-btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="cw-btn cw-btn-primary" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Add doctor"}</button>
        </div>
      </form>
    </Section>
  );
}

/* ---------- Views ---------- */
function Overview({ doctors, patients, appts, todays, goTo }) {
  const active = doctors.filter((d) => d.status === "active");
  const todayName = DAYS[(new Date().getDay() + 6) % 7];
  const upcoming = appts.filter((a) => a.date > day(0) && a.status === "booked").length;
  return (
    <>
      <p className="cw-summary">
        <strong>{active.length}</strong> active doctors, <strong>{patients.length}</strong> registered patients,{" "}
        <strong>{todays.length}</strong> appointments today, <strong>{upcoming}</strong> upcoming.
      </p>
      <Section id="ot-h" title="Today's appointments" action={<button className="cw-link" onClick={() => goTo("appointments")}>View all appointments</button>}>
        {todays.length ? <AppointmentsTable rows={todays} showDate={false} />
          : <Empty title="No appointments today" text="Bookings for today will appear here." />}
      </Section>
      <Section id="od-h" title="Doctors on duty today" action={<button className="cw-link" onClick={() => goTo("availability")}>Manage availability</button>}>
        {active.length ? (
          <div className="cw-tablewrap"><table className="cw-table">
            <thead><tr><th scope="col">Doctor</th><th scope="col" className="hide-sm">Specialty</th><th scope="col">Hours today</th><th scope="col" className="right">Appointments</th></tr></thead>
            <tbody>{active.map((d) => {
              const r = d.availability.find((x) => x.dayName === todayName);
              return (
                <tr key={d.id}>
                  <td className="strong">Dr. {d.name}</td><td className="hide-sm">{d.specialty}</td>
                  <td>{r.on ? `${fmtTime(r.start)} to ${fmtTime(r.end)}` : <span className="muted">Off today</span>}</td>
                  <td className="right">{todays.filter((a) => a.doctorId === d.id).length}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        ) : <Empty icon="doctor" title="No active doctors" text="Add a doctor or reactivate an existing one." />}
      </Section>
    </>
  );
}

function Doctors({ doctors, specialties, appts, onAdd, onEdit, onToggle, onRemove }) {
  const [q, setQ] = useState(""); const [status, setStatus] = useState("all"); const [spec, setSpec] = useState("all");
  const rows = doctors.filter((d) =>
    (status === "all" || d.status === status) && (spec === "all" || d.specialty === spec) &&
    (d.name + d.email + d.regNo).toLowerCase().includes(q.trim().toLowerCase()));
  const clear = () => { setQ(""); setStatus("all"); setSpec("all"); };
  return (
    <Section id="dr-h" title={`Doctors (${doctors.length})`}
      action={<button className="cw-btn cw-btn-primary" onClick={onAdd}><Icon name="plus" size={15} /> Add doctor</button>}>
      <div className="cw-filters">
        <SearchBox value={q} onChange={setQ} placeholder="Search name, email or registration no." />
        <Select label="Specialty" value={spec} onChange={setSpec} options={[["all", "All"], ...specialties.map((s) => [s, s])]} />
        <Select label="Status" value={status} onChange={setStatus} options={[["all", "All"], ["active", "Active"], ["inactive", "Inactive"]]} />
      </div>
      {rows.length ? (
        <div className="cw-tablewrap"><table className="cw-table">
          <thead><tr><th scope="col">Doctor</th><th scope="col" className="hide-sm">Contact</th><th scope="col">Specialty</th><th scope="col" className="hide-sm">Upcoming</th><th scope="col">Status</th><th scope="col" className="right">Actions</th></tr></thead>
          <tbody>{rows.map((d) => (
            <tr key={d.id}>
              <td><div className="strong">Dr. {d.name}</div><div className="muted small">{d.regNo}, {d.experience} yrs</div></td>
              <td className="hide-sm"><div>{d.email}</div><div className="muted small">{d.phone}</div></td>
              <td>{d.specialty}</td>
              <td className="hide-sm">{appts.filter((a) => a.doctorId === d.id && a.date >= day(0) && a.status === "booked").length}</td>
              <td><Tag status={d.status} /></td>
              <td className="right nowrap">
                <button className="cw-btn" onClick={() => onEdit(d)}><Icon name="edit" size={15} /> Edit</button>{" "}
                <button className="cw-btn" onClick={() => onToggle(d)}>
                  <Icon name={d.status === "active" ? "ban" : "check"} size={15} /> {d.status === "active" ? "Deactivate" : "Activate"}
                </button>{" "}
                <button className="cw-btn cw-btn-danger" onClick={() => onRemove(d)}><Icon name="trash" size={15} /> Remove</button>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : doctors.length === 0
        ? <Empty icon="doctor" title="No doctors yet" text="Add the first doctor to start accepting bookings." action={<button className="cw-btn cw-btn-primary" onClick={onAdd}>Add doctor</button>} />
        : <Empty icon="search" title="No matching doctors" text="Try a different search or filter." action={<button className="cw-btn" onClick={clear}>Clear filters</button>} />}
    </Section>
  );
}

function Patients({ patients, appts }) {
  const [q, setQ] = useState("");
  const rows = patients.filter((p) => (p.name + p.email + p.phone).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Section id="pt-h" title={`Registered patients (${patients.length})`}>
      {patients.length === 0 ? (
        <Empty icon="users" title="No patients yet" text="Patients appear here after they register." />
      ) : (
        <>
          <div className="cw-filters"><SearchBox value={q} onChange={setQ} placeholder="Search name, email or phone" /></div>
          {rows.length ? (
            <div className="cw-tablewrap"><table className="cw-table">
              <thead><tr><th scope="col">Patient</th><th scope="col" className="hide-sm">Contact</th><th scope="col" className="hide-sm">Registered</th><th scope="col" className="right">Appointments</th></tr></thead>
              <tbody>{rows.map((p) => (
                <tr key={p.id}>
                  <td><div className="strong">{p.name}</div></td>
                  <td className="hide-sm"><div>{p.email}</div><div className="muted small">{p.phone}</div></td>
                  <td className="hide-sm nowrap">{fmtDate(p.registered)}</td>
                  <td className="right">{appts.filter((a) => a.patientId === p.id).length}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Empty icon="search" title="No matching patients" text="Check the spelling or try an email address or phone number." action={<button className="cw-btn" onClick={() => setQ("")}>Clear search</button>} />}
        </>
      )}
    </Section>
  );
}

function AllAppointments({ doctors, appts, onCancel, onComplete, busyId }) {
  const [q, setQ] = useState(""); const [doc, setDoc] = useState("all"); const [status, setStatus] = useState("all"); const [when, setWhen] = useState("all");
  const today = day(0);
  const rows = appts
    .filter((a) => (doc === "all" || a.doctorId === doc) && (status === "all" || a.status === status) &&
      (when === "all" || (when === "today" && a.date === today) || (when === "upcoming" && a.date > today) || (when === "past" && a.date < today)) &&
      ((a.patientName || "") + (a.patientPhone || "")).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const clear = () => { setQ(""); setDoc("all"); setStatus("all"); setWhen("all"); };
  return (
    <Section id="ap-h" title={`All appointments (${appts.length})`}>
      <div className="cw-filters">
        <SearchBox value={q} onChange={setQ} placeholder="Search patient name or phone" />
        <Select label="Doctor" value={doc} onChange={setDoc} options={[["all", "All"], ...doctors.map((d) => [d.id, "Dr. " + d.name])]} />
        <Select label="When" value={when} onChange={setWhen} options={[["all", "All"], ["today", "Today"], ["upcoming", "Upcoming"], ["past", "Past"]]} />
        <Select label="Status" value={status} onChange={setStatus} options={[["all", "All"], ["booked", "Booked"], ["completed", "Completed"], ["cancelled", "Cancelled"]]} />
      </div>
      {rows.length ? <AppointmentsTable rows={rows} onCancel={onCancel} onComplete={onComplete} busyId={busyId} />
        : <Empty icon="search" title="No matching appointments" text="Try different filters." action={<button className="cw-btn" onClick={clear}>Clear filters</button>} />}
    </Section>
  );
}

function AvailabilityEditor({ doctor, initial, onSave }) {
  const [rows, setRows] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);
  const invalid = rows.some((r) => r.on && r.end <= r.start);
  const set = (i, p) => setRows((x) => x.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const save = async () => { setSaving(true); const ok = await onSave(doctor.id, rows); if (ok) setSaved(rows); setSaving(false); };
  return (
    <>
      {doctor.status === "inactive" && <p className="cw-banner"><Icon name="info" /> Dr. {doctor.name} is inactive, so these hours won't accept bookings until the account is activated.</p>}
      <div className="cw-tablewrap"><table className="cw-table">
        <thead><tr><th scope="col">Day</th><th scope="col">Available</th><th scope="col">From</th><th scope="col">To</th></tr></thead>
        <tbody>{rows.map((r, i) => {
          const bad = r.on && r.end <= r.start;
          return (
            <tr key={r.dayName}>
              <th scope="row" className="strong">{r.dayName}</th>
              <td><label className="cw-check"><input type="checkbox" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} /><span>{r.on ? "Available" : "Off"}</span></label></td>
              <td><input type="time" value={r.start} disabled={!r.on} aria-label={`${r.dayName} start time`} onChange={(e) => set(i, { start: e.target.value })} /></td>
              <td><input type="time" value={r.end} disabled={!r.on} aria-label={`${r.dayName} end time`} aria-invalid={bad} onChange={(e) => set(i, { end: e.target.value })} />
                {bad && <div className="cw-error small">End time must be after start time.</div>}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <div className="cw-formbar">
        <button className="cw-btn" disabled={!dirty || saving} onClick={() => setRows(saved)}>Discard changes</button>
        <button className="cw-btn cw-btn-primary" disabled={!dirty || invalid || saving} onClick={save}>{saving ? "Saving…" : "Save availability"}</button>
      </div>
    </>
  );
}

function Availability({ doctors, onSave, goTo }) {
  const [id, setId] = useState(doctors[0]?.id || "");
  if (doctors.length === 0)
    return <Section id="av-h" title="Doctor availability"><Empty icon="doctor" title="No doctors to manage" text="Add a doctor first." action={<button className="cw-btn cw-btn-primary" onClick={() => goTo("doctors")}>Go to doctors</button>} /></Section>;
  const doctor = doctors.find((d) => d.id === id) || doctors[0];
  return (
    <Section id="av-h" title="Doctor availability"
      action={<Select label="Doctor" value={doctor.id} onChange={setId} options={doctors.map((d) => [d.id, `Dr. ${d.name} (${d.specialty})`])} />}>
      <AvailabilityEditor key={doctor.id} doctor={doctor} initial={doctor.availability} onSave={onSave} />
    </Section>
  );
}

/* ---------- Page ---------- */
const NAV = [
  { id: "overview", label: "Overview", icon: "grid" },
  { id: "doctors", label: "Doctors", icon: "doctor" },
  { id: "patients", label: "Patients", icon: "users" },
  { id: "appointments", label: "Appointments", icon: "calendar" },
  { id: "availability", label: "Availability", icon: "clock" },
];

export default function AdminDashboard() {
  const { user: admin, logout } = useAuth();
  const specialties = doctorsApi.useSpecializations();
  const [formErrors, setFormErrors] = useState(null);
  const [view, setView] = useState("overview");
  const [form, setForm] = useState(null); // null | { doctor?: doctor }
  const [navOpen, setNavOpen] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);

  const toast = useCallback((kind, text) => { setToastMsg({ kind, text }); setTimeout(() => setToastMsg(null), 4000); }, []);
  const load = useCallback(async () => {
    setError(false); setData(null);
    try { setData(await loadAll()); }
    catch { setError(true); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const doctors = data?.doctors || [], patients = data?.patients || [], appts = data?.appts || [];
  const set = (patch) => setData((p) => ({ ...p, ...patch }));
  const todays = useMemo(() => appts.filter((a) => a.date === day(0)).sort((a, b) => a.time.localeCompare(b.time)), [appts]);
  const upcomingCount = (docId) => appts.filter((a) => a.doctorId === docId && a.date >= day(0) && a.status === "booked").length;

  // Real API calls: returns { data } on success, null after showing an error toast.
  const callApi = async (fn, okMsg) => {
    try { const data = await fn(); toast("success", okMsg); return { data }; }
    catch (e) { toast("error", e.message || "That didn't work. Try again."); return null; }
  };
  const patchDoctors = (fn) => setData((p) => ({ ...p, doctors: fn(p.doctors) }));

  const saveDoctor = async (v) => {
    setSaving(true); setFormErrors(null);
    const body = { fullName: v.name, email: v.email, phone: v.phone, specialty: v.specialty, regNo: v.regNo, experience: v.experience };
    try {
      const { doctor } = v.id
        ? await doctorsApi.updateDoctor(v.id, body)
        : await doctorsApi.createDoctor({ ...body, password: v.password, status: v.status });
      patchDoctors((list) => (v.id ? list.map((d) => (d.id === doctor.id ? doctor : d)) : [...list, doctor]));
      toast("success", v.id ? `Dr. ${doctor.name} updated.` : `Dr. ${doctor.name} added.`);
      setForm(null);
    } catch (e) {
      const f = { ...(e.fields || {}) };
      if (f.fullName) f.name = f.fullName; // the form calls it "name"
      if (Object.keys(f).length) setFormErrors(f); else toast("error", e.message);
    } finally { setSaving(false); }
  };
  const askToggle = (d) => {
    const n = upcomingCount(d.id), off = d.status === "active";
    setConfirm({
      title: off ? `Deactivate Dr. ${d.name}?` : `Activate Dr. ${d.name}?`,
      text: off ? `They will stop receiving new bookings and can no longer sign in.${n ? ` Their ${n} upcoming appointment${n > 1 ? "s" : ""} will stay scheduled.` : ""}` : "They will be able to sign in and receive bookings again.",
      confirmLabel: off ? "Deactivate" : "Activate", danger: off,
      onConfirm: async () => {
        const r = await callApi(() => doctorsApi.setDoctorStatus(d.id, off ? "inactive" : "active"), `Dr. ${d.name} ${off ? "deactivated" : "activated"}.`);
        if (r) patchDoctors((list) => list.map((x) => (x.id === d.id ? r.data.doctor : x)));
      },
    });
  };
  const askRemove = (d) => {
    const n = upcomingCount(d.id);
    setConfirm({
      title: `Remove Dr. ${d.name}?`,
      text: `This permanently removes the doctor, their login and their availability.${n ? ` Their ${n} upcoming appointment${n > 1 ? "s" : ""} will be cancelled.` : ""} To keep records, deactivate instead.`,
      confirmLabel: "Remove doctor", danger: true,
      onConfirm: async () => {
        const r = await callApi(() => doctorsApi.deleteDoctor(d.id), `Dr. ${d.name} removed.`);
        if (r) {
          setData((p) => ({ ...p, doctors: p.doctors.filter((x) => x.id !== d.id) }));
          refreshAppts(); // the server cancelled their upcoming bookings
        }
      },
    });
  };
  const refreshAppts = () => appointmentsApi.listAllAppointments().then(({ appointments }) => set({ appts: appointments })).catch(() => {});
  // Runs an appointment change on the server, then swaps in the updated row. If it changed under us (409/404), re-read.
  const changeAppt = async (a, fn, okMsg) => {
    setBusyId(a.id);
    try {
      const { appointment } = await fn();
      setData((p) => ({ ...p, appts: p.appts.map((x) => (x.id === a.id ? appointment : x)) }));
      toast("success", okMsg);
    } catch (e) {
      toast("error", e.message || "That didn't work. Try again.");
      if (e.status === 409 || e.status === 404) refreshAppts();
    } finally { setBusyId(null); }
  };
  const askCancel = (a) => setConfirm({
    title: "Cancel this appointment?",
    text: `${patLabel(a)} with ${docLabel(a)}, ${fmtDay(a.date)} at ${fmtTime(a.time)}. The time slot will be released.`,
    confirmLabel: "Cancel appointment", danger: true,
    onConfirm: () => changeAppt(a, () => appointmentsApi.cancelAppointment(a.id), "Appointment cancelled."),
  });
  const complete = (a) => changeAppt(a, () => appointmentsApi.updateAppointmentStatus(a.id, "completed"), "Appointment marked as completed.");
  const saveAvail = async (docId, rows) => {
    const r = await callApi(() => doctorsApi.saveAvailability(docId, rows), "Availability saved.");
    if (r) patchDoctors((list) => list.map((d) => (d.id === docId ? { ...d, availability: r.data.availability } : d)));
    return !!r;
  };

  const goTo = (id) => { setView(id); setForm(null); setNavOpen(false); };
  const title = form ? (form.doctor ? "Edit doctor" : "Add doctor") : NAV.find((n) => n.id === view).label;

  let body;
  if (error) body = <Empty icon="alert" title="We couldn't load the dashboard" text="Check your connection and try again." action={<button className="cw-btn cw-btn-primary" onClick={load}>Try again</button>} />;
  else if (!data) body = <Skeleton />;
  else if (form) body = <DoctorForm key={form.doctor?.id || "new"} initial={form.doctor} specialties={specialties} serverErrors={formErrors} saving={saving} onSave={saveDoctor} onCancel={() => setForm(null)} />;
  else if (view === "overview") body = <Overview {...{ doctors, patients, appts, todays, goTo }} />;
  else if (view === "doctors") body = <Doctors doctors={doctors} specialties={specialties} appts={appts} onAdd={() => { setFormErrors(null); setForm({}); }} onEdit={(d) => { setFormErrors(null); setForm({ doctor: d }); }} onToggle={askToggle} onRemove={askRemove} />;
  else if (view === "patients") body = <Patients patients={patients} appts={appts} />;
  else if (view === "appointments") body = <AllAppointments {...{ doctors, appts, busyId }} onCancel={askCancel} onComplete={complete} />;
  else body = <Availability doctors={doctors} onSave={saveAvail} goTo={goTo} />;

  return (
    <div className="cw">
      <style>{baseCss}</style>
      <header className="cw-topbar">
        <button className="cw-iconbtn" aria-label="Open menu" aria-expanded={navOpen} onClick={() => setNavOpen(!navOpen)}><Icon name="menu" size={22} /></button>
        <Logo />
      </header>
      <aside className={"cw-side" + (navOpen ? " open" : "")}>
        <Logo />
        <nav aria-label="Admin navigation">
          {NAV.map((n) => (
            <button key={n.id} className={"cw-nav" + (view === n.id && !form ? " active" : "")} aria-current={view === n.id && !form ? "page" : undefined} onClick={() => goTo(n.id)}>
              <Icon name={n.icon} size={18} /> {n.label}
            </button>
          ))}
        </nav>
        <div className="cw-user">
          <div className="strong">{admin.fullName}</div><div className="small">Administrator</div>
          <button className="cw-nav" onClick={logout}><Icon name="logout" size={18} /> Sign out</button>
        </div>
      </aside>
      <main className="cw-main">
        <div className="cw-pagehead">
          <h1>{title}</h1>
          <p className="muted">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
        </div>
        {body}
      </main>
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} onConfirm={() => { const f = confirm.onConfirm; setConfirm(null); f(); }} />}
      {toastMsg && (
        <div className={"cw-toast " + toastMsg.kind} role="status" aria-live="polite">
          <Icon name={toastMsg.kind === "error" ? "alert" : toastMsg.kind === "info" ? "info" : "check"} />{toastMsg.text}
        </div>
      )}
    </div>
  );
}

