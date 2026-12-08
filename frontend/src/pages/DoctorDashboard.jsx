import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { getDoctor, saveAvailability } from "../api/doctors";
import { listDoctorAppointments, updateAppointmentStatus } from "../api/appointments";
import {
  Icon, Logo, Empty, Skeleton, Section, SearchBox, Select, ConfirmDialog, StatusTag, useToast,
  fmtTime, fmtDay, isoDay, baseCss,
} from "../components/ui";

/**
 * MediSlot Hospital: Doctor Dashboard.
 *
 * Same design system as the other dashboards (navy #12304A, teal #0E7C86, tables for data).
 * Appointments and availability use the real APIs. The server only ever returns THIS doctor's appointments,
 * and refuses status changes on anyone else's.
 * Route: <Route path="/doctor/dashboard" element={<ProtectedRoute roles={["doctor"]}><DoctorDashboard /></ProtectedRoute>} />
 */

const sortByStart = (rows) => [...rows].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

/* ---------- Appointment table ---------- */
function AppointmentTable({ rows, onAction, showDate, busyId }) {
  const today = isoDay(0);
  return (
    <div className="cw-tablewrap">
      <table className="cw-table">
        <thead>
          <tr>
            {showDate && <th scope="col">Date</th>}
            <th scope="col">Time</th>
            <th scope="col">Patient</th>
            <th scope="col" className="hide-sm">Visit</th>
            <th scope="col">Status</th>
            <th scope="col" className="right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const open = a.status === "booked";
            const busy = busyId === a.id;
            const tooEarly = a.date > today; // the server enforces this too
            return (
              <tr key={a.id}>
                {showDate && <td className="nowrap">{fmtDay(a.date)}</td>}
                <td className="nowrap">{fmtTime(a.time)}</td>
                <td>
                  <div className="strong">{a.patientName || "Unknown patient"}</div>
                  {a.patientPhone && <div className="muted small">{a.patientPhone}</div>}
                </td>
                <td className="hide-sm">
                  <div>{a.type}</div>
                  {a.reason && <div className="muted small">{a.reason}</div>}
                </td>
                <td><StatusTag status={a.status} /></td>
                <td className="right nowrap">
                  {open ? (
                    <>
                      <button className="cw-btn cw-btn-primary" disabled={busy || tooEarly}
                        title={tooEarly ? "You can complete an appointment on the day it takes place." : undefined}
                        onClick={() => onAction(a, "completed")}>
                        <Icon name="check" size={15} /> Complete
                      </button>{" "}
                      <button className="cw-btn cw-btn-danger" disabled={busy} onClick={() => onAction(a, "cancelled")}>
                        <Icon name="x" size={15} /> Cancel
                      </button>
                    </>
                  ) : <span className="muted small">No actions</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- Views ---------- */
function Overview({ todays, upcoming, onAction, busyId, goTo }) {
  const left = todays.filter((a) => a.status === "booked").length;
  return (
    <>
      <p className="cw-summary">
        <strong>{todays.length}</strong> today, <strong>{left}</strong> still to see,{" "}
        <strong>{upcoming.length}</strong> upcoming.
      </p>
      <Section id="t-h" title="Today's appointments">
        {todays.length
          ? <AppointmentTable rows={todays} onAction={onAction} busyId={busyId} />
          : <Empty title="No appointments today" text="Bookings made for today will appear here." />}
      </Section>
      <Section id="u-h" title="Upcoming appointments" action={<button className="cw-link" onClick={() => goTo("appointments")}>View all appointments</button>}>
        {upcoming.length
          ? <AppointmentTable rows={upcoming.slice(0, 5)} onAction={onAction} showDate busyId={busyId} />
          : <Empty title="No upcoming appointments" text="Future bookings will be listed here." />}
      </Section>
    </>
  );
}

function AllAppointments({ rows, onAction, busyId }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [when, setWhen] = useState("all");
  const today = isoDay(0);
  const needle = q.trim().toLowerCase();
  const filtered = rows.filter((a) =>
    (status === "all" || a.status === status) &&
    (when === "all" || (when === "today" && a.date === today) || (when === "upcoming" && a.date > today) || (when === "past" && a.date < today)) &&
    ((a.patientName || "") + (a.patientPhone || "")).toLowerCase().includes(needle));
  const clear = () => { setQ(""); setStatus("all"); setWhen("all"); };
  return (
    <Section id="all-h" title={`All appointments (${rows.length})`}>
      <div className="cw-filters">
        <SearchBox value={q} onChange={setQ} placeholder="Search patient name or phone" />
        <Select label="When" value={when} onChange={setWhen} options={[["all", "All"], ["today", "Today"], ["upcoming", "Upcoming"], ["past", "Past"]]} />
        <Select label="Status" value={status} onChange={setStatus} options={[["all", "All"], ["booked", "Booked"], ["completed", "Completed"], ["cancelled", "Cancelled"]]} />
      </div>
      {filtered.length
        ? <AppointmentTable rows={filtered} onAction={onAction} showDate busyId={busyId} />
        : rows.length
          ? <Empty icon="search" title="No matching appointments" text="Try a different name or filter." action={<button className="cw-btn" onClick={clear}>Clear filters</button>} />
          : <Empty title="No appointments yet" text="Bookings made by patients will appear here." />}
    </Section>
  );
}

function Availability({ doctorId, initial, onSaved, toast }) {
  const [rows, setRows] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);
  const invalid = rows.some((r) => r.on && r.end <= r.start);
  const set = (i, patch) => setRows((p) => p.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    setSaving(true);
    try {
      const { availability } = await saveAvailability(doctorId, rows);
      setRows(availability); setSaved(availability); onSaved(availability);
      toast("success", "Availability saved.");
    } catch (e) { toast("error", e.message || "Could not save availability. Try again."); }
    finally { setSaving(false); }
  };

  return (
    <Section id="av-h" title="Weekly availability">
      <p className="muted cw-note">
        Patients can only book within the hours you set here, in 30-minute slots. Appointments that are already booked stay as they are if you shorten your hours.
      </p>
      <div className="cw-tablewrap">
        <table className="cw-table">
          <thead>
            <tr><th scope="col">Day</th><th scope="col">Available</th><th scope="col">From</th><th scope="col">To</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const bad = r.on && r.end <= r.start;
              return (
                <tr key={r.dayName}>
                  <th scope="row" className="strong">{r.dayName}</th>
                  <td>
                    <label className="cw-check">
                      <input type="checkbox" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} />
                      <span>{r.on ? "Available" : "Off"}</span>
                    </label>
                  </td>
                  <td><input type="time" value={r.start} disabled={!r.on} aria-label={`${r.dayName} start time`} onChange={(e) => set(i, { start: e.target.value })} /></td>
                  <td>
                    <input type="time" value={r.end} disabled={!r.on} aria-label={`${r.dayName} end time`} aria-invalid={bad} onChange={(e) => set(i, { end: e.target.value })} />
                    {bad && <div className="cw-error small">End time must be after start time.</div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="cw-formbar">
        <button className="cw-btn" disabled={!dirty || saving} onClick={() => setRows(saved)}>Discard changes</button>
        <button className="cw-btn cw-btn-primary" disabled={!dirty || invalid || saving} onClick={save}>
          {saving ? "Saving…" : "Save availability"}
        </button>
      </div>
    </Section>
  );
}

/* ---------- Page ---------- */
const NAV = [
  { id: "overview", label: "Overview", icon: "grid" },
  { id: "appointments", label: "Appointments", icon: "calendar" },
  { id: "availability", label: "Availability", icon: "clock" },
];

export default function DoctorDashboard() {
  const { user, logout } = useAuth();
  const [view, setView] = useState("overview");
  const [navOpen, setNavOpen] = useState(false);
  const [appts, setAppts] = useState(null);
  const [profile, setProfile] = useState(null); // the doctor's own profile: specialty and availability
  const [error, setError] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [toast, toastNode] = useToast();

  const load = useCallback(async () => {
    setError(false); setAppts(null); setProfile(null);
    try {
      const [a, d] = await Promise.all([listDoctorAppointments(), getDoctor(user.id)]);
      setAppts(a.appointments); setProfile(d.doctor);
    } catch { setError(true); }
  }, [user.id]);
  useEffect(() => { load(); }, [load]);

  // Re-read the list without the loading screen (used when the server says something changed under us).
  const refresh = () => listDoctorAppointments().then((a) => setAppts(a.appointments)).catch(() => {});

  const mine = useMemo(() => sortByStart(appts || []), [appts]);
  const today = isoDay(0);
  const todays = mine.filter((a) => a.date === today);
  const upcoming = mine.filter((a) => a.date > today && a.status === "booked");

  const applyStatus = async (a, status) => {
    setBusyId(a.id);
    try {
      const { appointment } = await updateAppointmentStatus(a.id, status);
      setAppts((p) => p.map((x) => (x.id === a.id ? appointment : x)));
      toast("success", `Appointment for ${a.patientName || "the patient"} ${status === "completed" ? "marked as completed" : "cancelled"}.`);
    } catch (e) {
      toast("error", e.message);
      if (e.status === 409 || e.status === 404) refresh();
    } finally { setBusyId(null); }
  };
  const onAction = (a, status) => (status === "cancelled"
    ? setConfirm({
      title: "Cancel this appointment?",
      text: `${a.patientName || "The patient"}, ${fmtDay(a.date)} at ${fmtTime(a.time)}. The time slot will be released.`,
      confirmLabel: "Cancel appointment", danger: true,
      onConfirm: () => applyStatus(a, "cancelled"),
    })
    : applyStatus(a, status));

  const goTo = (id) => { setView(id); setNavOpen(false); };
  const title = NAV.find((n) => n.id === view).label;

  let body;
  if (error) {
    body = <Empty icon="alert" title="We couldn't load your schedule" text="Check your connection and try again." action={<button className="cw-btn cw-btn-primary" onClick={load}>Try again</button>} />;
  } else if (!appts || !profile) {
    body = <Skeleton />;
  } else if (view === "overview") {
    body = <Overview todays={todays} upcoming={upcoming} onAction={onAction} busyId={busyId} goTo={goTo} />;
  } else if (view === "appointments") {
    body = <AllAppointments rows={mine} onAction={onAction} busyId={busyId} />;
  } else {
    body = <Availability doctorId={user.id} initial={profile.availability} onSaved={(availability) => setProfile((p) => ({ ...p, availability }))} toast={toast} />;
  }

  return (
    <div className="cw">
      <style>{baseCss}</style>
      <header className="cw-topbar">
        <button className="cw-iconbtn" aria-label="Open menu" aria-expanded={navOpen} onClick={() => setNavOpen(!navOpen)}><Icon name="menu" size={22} /></button>
        <Logo />
      </header>
      <aside className={"cw-side" + (navOpen ? " open" : "")}>
        <Logo />
        <nav aria-label="Doctor navigation">
          {NAV.map((n) => (
            <button key={n.id} className={"cw-nav" + (view === n.id ? " active" : "")} aria-current={view === n.id ? "page" : undefined} onClick={() => goTo(n.id)}>
              <Icon name={n.icon} size={18} /> {n.label}
            </button>
          ))}
        </nav>
        <div className="cw-user">
          <div className="strong">Dr. {user.fullName}</div>
          <div className="small">{profile?.specialty || "Doctor"}</div>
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
      {toastNode}
    </div>
  );
}
