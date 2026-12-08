import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import HealthHub from "./HealthHub";
import { listDoctors, getDoctor, useSpecializations } from "../api/doctors";
import { getSlots, bookAppointment, listPatientAppointments, cancelAppointment } from "../api/appointments";
import {
  Icon, Logo, Empty, Skeleton, Section, SearchBox, Select, ConfirmDialog, StatusTag, useToast,
  fmtTime, fmtDay, fmtDate, fmtLongDay, isoDay, startsInFuture, doctorLabel, baseCss,
} from "../components/ui";

/**
 * Patient dashboard: find a doctor, book a time, manage your own appointments.
 * Booking uses the real APIs (see ../api/appointments.js). The server checks every rule again, so what you see
 * here is only a convenience: a time can be taken between you opening the page and pressing "Confirm booking".
 */

const patientCss = `.cw-side{overflow-y:auto}.cw-side nav{overflow-y:auto;min-height:0}.pd-meta{padding:14px 16px 4px}.pd-meta p{margin:0}.pd-status{color:var(--muted);font-size:12.5px;min-width:70px}
.pd-actions{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.pd-feature-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;padding:14px 16px}
.pd-feature{border:1px solid var(--line,#dce3e8);border-radius:8px;padding:14px;background:rgba(255,255,255,.82)}
.pd-feature h3{font-size:14px;margin:0 0 8px;color:var(--ink,#12304a)}
.pd-feature p{font-size:12.5px;color:var(--muted);margin:0 0 10px;line-height:1.5}
.pd-checks{display:grid;gap:9px}
.pd-check{display:flex;align-items:flex-start;gap:9px;font-size:13px;color:var(--ink,#12304a);cursor:pointer}
.pd-check input{margin-top:2px;accent-color:var(--teal,#0e7c86)}
.pd-progress{height:5px;background:#e8eef1;border-radius:9px;overflow:hidden;margin-top:12px}
.pd-progress span{display:block;height:100%;background:var(--teal,#0e7c86);transition:width .2s}
.pd-feature .cw-btn{margin-top:4px}`;

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayName = (iso) => DAY_NAMES[(new Date(iso + "T00:00:00").getDay() + 6) % 7];
const VISIT_TYPES = ["Consultation", "Follow-up", "Check-up", "Results"]; // same list the server accepts
const MAX_DAYS_AHEAD = 60; // same as the server's limit

const abbr = (day) => day.slice(0, 3);
function summarize(rows) {
  const on = rows.filter((r) => r.on);
  if (!on.length) return "No hours set";
  const same = on.every((r) => r.start === on[0].start && r.end === on[0].end);
  const days = on.map((r) => abbr(r.dayName)).join(", ");
  return same ? `${days}, ${fmtTime(on[0].start)} to ${fmtTime(on[0].end)}` : `${days} (hours vary)`;
}
/** The first day in the next two weeks the doctor works, so the date picker opens on something bookable. */
function firstWorkingDate(availability) {
  for (let i = 0; i < 14; i++) {
    const d = isoDay(i);
    if (availability.find((r) => r.dayName === dayName(d))?.on) return d;
  }
  return isoDay(0);
}

/* ---------- Doctor details ---------- */
function DoctorDetail({ id, onBack, onBook }) {
  const [doctor, setDoctor] = useState(null);
  const [error, setError] = useState(null); // null | "missing" | "failed"
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let off = false;
    setDoctor(null); setError(null);
    getDoctor(id)
      .then((d) => !off && setDoctor(d.doctor))
      .catch((e) => !off && setError(e.status === 404 ? "missing" : "failed"));
    return () => { off = true; };
  }, [id, tick]);

  const back = <button className="cw-link" onClick={onBack}><Icon name="back" size={14} /> Back to doctors</button>;
  if (error) {
    return (
      <Section id="dd-h" title="Doctor details" action={back}>
        <Empty icon="alert"
          title={error === "missing" ? "This doctor isn't available" : "We couldn't load this doctor"}
          text={error === "missing" ? "They may no longer be accepting patients." : "Check your connection and try again."}
          action={error === "failed" ? <button className="cw-btn cw-btn-primary" onClick={() => setTick((t) => t + 1)}>Try again</button> : undefined} />
      </Section>
    );
  }
  if (!doctor) return <Skeleton />;
  return (
    <Section id="dd-h" title={`Dr. ${doctor.name}`}
      action={<div className="pd-actions">{back}<button className="cw-btn cw-btn-primary" onClick={onBook}><Icon name="calendar" size={15} /> Book appointment</button></div>}>
      <div className="pd-meta">
        <p className="strong">{doctor.specialty}</p>
        <p className="muted">{doctor.experience} years of experience</p>
      </div>
      <div className="cw-tablewrap">
        <table className="cw-table">
          <caption className="cw-note muted" style={{ textAlign: "left", padding: "14px 16px 8px" }}>Weekly availability</caption>
          <thead><tr><th scope="col">Day</th><th scope="col">Hours</th></tr></thead>
          <tbody>
            {doctor.availability.map((r) => (
              <tr key={r.dayName}>
                <th scope="row" className="strong">{r.dayName}</th>
                <td>{r.on ? `${fmtTime(r.start)} to ${fmtTime(r.end)}` : <span className="muted">Not available</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

/* ---------- Book an appointment ---------- */
function BookingPanel({ doctorId, onBack, onBooked, toast }) {
  const [doctor, setDoctor] = useState(null);
  const [loadError, setLoadError] = useState(null); // null | "missing" | "failed"
  const [docTick, setDocTick] = useState(0);
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState(null);         // null while loading
  const [slotsError, setSlotsError] = useState("");
  const [slotTick, setSlotTick] = useState(0);
  const [time, setTime] = useState(null);
  const [type, setType] = useState("Consultation");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    let off = false;
    setDoctor(null); setLoadError(null);
    getDoctor(doctorId)
      .then((d) => { if (off) return; setDoctor(d.doctor); setDate(firstWorkingDate(d.doctor.availability)); })
      .catch((e) => !off && setLoadError(e.status === 404 ? "missing" : "failed"));
    return () => { off = true; };
  }, [doctorId, docTick]);

  // Whenever the date changes (or after a failed booking), ask the server which times are free.
  useEffect(() => {
    setTime(null);
    if (!doctor || !date) { setSlots(null); return undefined; }
    let off = false;
    setSlots(null); setSlotsError("");
    getSlots(doctorId, date)
      .then((r) => !off && setSlots(r))
      .catch((e) => !off && setSlotsError(e.fields?.date || e.message || "We couldn't load the times."));
    return () => { off = true; };
  }, [doctor, doctorId, date, slotTick]);

  const back = <button className="cw-link" onClick={onBack}><Icon name="back" size={14} /> Back to doctors</button>;
  if (loadError) {
    return (
      <Section id="bk-h" title="Book an appointment" action={back}>
        <Empty icon="alert"
          title={loadError === "missing" ? "This doctor isn't available" : "We couldn't load this doctor"}
          text={loadError === "missing" ? "They may no longer be accepting patients." : "Check your connection and try again."}
          action={loadError === "failed" ? <button className="cw-btn cw-btn-primary" onClick={() => setDocTick((t) => t + 1)}>Try again</button> : undefined} />
      </Section>
    );
  }
  if (!doctor) return <Skeleton />;

  const submit = async (e) => {
    e.preventDefault();
    if (!time || saving) return;
    setSaving(true); setFormError("");
    try {
      await bookAppointment({ doctorId, date, time, type, reason: reason.trim() || undefined });
      toast("success", `Appointment booked for ${fmtDay(date)} at ${fmtTime(time)}.`);
      onBooked();
    } catch (err) {
      setFormError(err.fields?.time || err.fields?.date || err.message);
      if (err.status === 409 || err.status === 400) setSlotTick((t) => t + 1); // show the current availability
    } finally { setSaving(false); }
  };

  let slotsBody;
  if (!doctor.availability.some((r) => r.on)) {
    slotsBody = <Empty icon="clock" title="No hours set" text="This doctor hasn't set any available hours yet." />;
  } else if (!date) {
    slotsBody = <Empty icon="calendar" title="Choose a date" text="Pick a day to see the available times." />;
  } else if (slotsError) {
    slotsBody = <Empty icon="alert" title="We couldn't load the times" text={slotsError}
      action={<button className="cw-btn cw-btn-primary" onClick={() => setSlotTick((t) => t + 1)}>Try again</button>} />;
  } else if (!slots) {
    slotsBody = <div style={{ padding: 16 }}><Skeleton /></div>;
  } else if (slots.dayOff) {
    slotsBody = <Empty icon="calendar" title={`Not available on ${dayName(date)}s`} text={`Dr. ${doctor.name} doesn't see patients on this day. Choose another date.`} />;
  } else if (slots.slots.length === 0) {
    slotsBody = <Empty icon="clock" title="No times left on this day" text="Every time has already passed. Try another date." />;
  } else if (slots.slots.every((s) => !s.available)) {
    slotsBody = <Empty icon="calendar" title="Fully booked" text="Every time on this day is taken. Try another date." />;
  } else {
    slotsBody = (
      <div className="cw-slots" role="group" aria-label={`Times on ${fmtLongDay(date)}`}>
        {slots.slots.map((s) => (
          <button key={s.time} type="button" className="cw-slot" disabled={!s.available} aria-pressed={time === s.time}
            title={s.available ? undefined : "Already booked"}
            onClick={() => { setTime(s.time); setFormError(""); }}>
            {fmtTime(s.time)}
          </button>
        ))}
      </div>
    );
  }

  return (
    <Section id="bk-h" title={`Book with Dr. ${doctor.name}`} action={back}>
      <div className="pd-meta">
        <p className="strong">{doctor.specialty}</p>
        <p className="muted">Usually available: {summarize(doctor.availability)}</p>
      </div>
      <div className="cw-filters">
        <label className="cw-field-inline"><span>Date</span>
          <input type="date" value={date} min={isoDay(0)} max={isoDay(MAX_DAYS_AHEAD)}
            onChange={(e) => { setDate(e.target.value); setFormError(""); }} />
        </label>
        {slots && !slots.dayOff && <span className="muted small">{slots.slotMinutes}-minute appointments. Struck-through times are already booked.</span>}
      </div>
      {slotsBody}
      <form onSubmit={submit} noValidate>
        <div className="cw-picked" aria-live="polite">
          {time
            ? <><span className="strong">{fmtLongDay(date)}, {fmtTime(time)}</span> with Dr. {doctor.name}</>
            : <span className="muted">Select a time to continue.</span>}
        </div>
        {formError && <p className="cw-alert" role="alert"><Icon name="alert" /> {formError}</p>}
        <div className="cw-form">
          <div className="cw-formgrid">
            <div className="cw-field">
              <label htmlFor="bk-type">Visit type</label>
              <select id="bk-type" value={type} onChange={(e) => setType(e.target.value)}>
                {VISIT_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="cw-field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="bk-reason">Reason for visit <span className="muted">(optional)</span></label>
              <textarea id="bk-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
              <p className="muted small">{reason.length}/200. A short note for the doctor, such as your main symptom.</p>
            </div>
          </div>
          <div className="cw-formbar">
            <button type="button" className="cw-btn" onClick={onBack}>Cancel</button>
            <button type="submit" className="cw-btn cw-btn-primary" disabled={!time || saving}>{saving ? "Booking…" : "Confirm booking"}</button>
          </div>
        </div>
      </form>
    </Section>
  );
}

/* ---------- Find a doctor ---------- */
function FindDoctor({ toast, onBooked }) {
  const specialties = useSpecializations();
  const [search, setSearch] = useState("");
  const [specialty, setSpecialty] = useState("all");
  const [doctors, setDoctors] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState(null);
  const [booking, setBooking] = useState(false);

  // Searching hits the API (name search + specialization filter), debounced while typing.
  useEffect(() => {
    let off = false;
    setBusy(true); setError(false);
    const t = setTimeout(async () => {
      try {
        const d = await listDoctors({ search: search.trim().slice(0, 100), specialty: specialty === "all" ? "" : specialty });
        if (!off) setDoctors(d.doctors);
      } catch { if (!off) setError(true); }
      finally { if (!off) setBusy(false); }
    }, 250);
    return () => { off = true; clearTimeout(t); };
  }, [search, specialty, reload]);

  const filtered = search.trim() !== "" || specialty !== "all";
  const clear = () => { setSearch(""); setSpecialty("all"); };
  const open = (id, book) => { setSelected(id); setBooking(book); };
  const close = () => { setSelected(null); setBooking(false); };

  if (selected && booking) return <BookingPanel doctorId={selected} onBack={close} onBooked={onBooked} toast={toast} />;
  if (selected) return <DoctorDetail id={selected} onBack={close} onBook={() => setBooking(true)} />;
  if (error) return <Empty icon="alert" title="We couldn't load the doctors" text="Check your connection and try again." action={<button className="cw-btn cw-btn-primary" onClick={() => setReload((n) => n + 1)}>Try again</button>} />;
  if (!doctors) return <Skeleton />;
  return (
    <Section id="fd-h" title={`Doctors (${doctors.length})`}>
      <div className="cw-filters">
        <SearchBox value={search} onChange={setSearch} placeholder="Search by doctor name" />
        <Select label="Specialty" value={specialty} onChange={setSpecialty} options={[["all", "All"], ...specialties.map((s) => [s, s])]} />
        <span className="pd-status" aria-live="polite">{busy ? "Updating…" : ""}</span>
      </div>
      {doctors.length ? (
        <div className="cw-tablewrap"><table className="cw-table">
          <thead><tr><th scope="col">Doctor</th><th scope="col">Specialty</th><th scope="col" className="hide-sm">Experience</th><th scope="col" className="hide-sm">Usually available</th><th scope="col" className="right">Actions</th></tr></thead>
          <tbody>{doctors.map((d) => (
            <tr key={d.id}>
              <td className="strong">Dr. {d.name}</td>
              <td>{d.specialty}</td>
              <td className="hide-sm">{d.experience} yrs</td>
              <td className="hide-sm">{summarize(d.availability)}</td>
              <td className="right nowrap">
                <button className="cw-btn" onClick={() => open(d.id, false)}>View availability</button>{" "}
                <button className="cw-btn cw-btn-primary" onClick={() => open(d.id, true)}>Book</button>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : filtered
        ? <Empty icon="search" title="No doctors found" text="Try a different name or specialty." action={<button className="cw-btn" onClick={clear}>Clear filters</button>} />
        : <Empty icon="doctor" title="No doctors available yet" text="Check back soon." />}
    </Section>
  );
}

/* ---------- My appointments ---------- */
function ApptTable({ rows, onCancel, busyId, withYear }) {
  return (
    <div className="cw-tablewrap"><table className="cw-table">
      <thead><tr>
        <th scope="col">Date</th><th scope="col">Time</th><th scope="col">Doctor</th>
        <th scope="col" className="hide-sm">Visit</th><th scope="col">Status</th>
        {onCancel && <th scope="col" className="right">Actions</th>}
      </tr></thead>
      <tbody>{rows.map((a) => (
        <tr key={a.id}>
          <td className="nowrap">{(withYear ? fmtDate : fmtDay)(a.date)}</td>
          <td className="nowrap">{fmtTime(a.time)}</td>
          <td><div className="strong">{doctorLabel(a)}</div>{a.specialty && <div className="muted small">{a.specialty}</div>}</td>
          <td className="hide-sm"><div>{a.type}</div>{a.reason && <div className="muted small">{a.reason}</div>}</td>
          <td><StatusTag status={a.status} /></td>
          {onCancel && (
            <td className="right nowrap">
              <button className="cw-btn cw-btn-danger" disabled={busyId === a.id} onClick={() => onCancel(a)}><Icon name="x" size={15} /> Cancel</button>
            </td>
          )}
        </tr>
      ))}</tbody>
    </table></div>
  );
}


function AppointmentTools({ appointment }) {
  const items = [
    "Note down the questions you want to ask",
    "Bring any previous reports or prescriptions you already have",
    "Keep your appointment confirmation handy",
    "Plan your route and aim to arrive 10 minutes early",
  ];
  const [checked, setChecked] = useState([]);
  useEffect(() => { setChecked([]); }, [appointment?.id]);

  const addToCalendar = () => {
    if (!appointment) return;
    const [year, month, date] = appointment.date.split("-").map(Number);
    const [hour, minute] = appointment.time.split(":").map(Number);
    const start = new Date(year, month - 1, date, hour, minute);
    const stamp = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") +
      String(d.getDate()).padStart(2, "0") + "T" + String(d.getHours()).padStart(2, "0") +
      String(d.getMinutes()).padStart(2, "0") + "00";
    const escapeIcs = (v) => String(v || "").replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\n/g, "\\n");
    const title = `MediSlot appointment with ${doctorLabel(appointment)}`;
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MediSlot//Appointment//EN",
      "BEGIN:VEVENT", `UID:${appointment.id}@medislot`, `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(start)}`, `SUMMARY:${escapeIcs(title)}`,
      `DESCRIPTION:${escapeIcs(`${appointment.type || "Appointment"}${appointment.reason ? " - " + appointment.reason : ""}`)}`,
      "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "medislot-appointment.ics"; a.click();
    URL.revokeObjectURL(url);
  };

  if (!appointment) return null;
  return (
    <Section id="prep-h" title="Get ready for your visit">
      <div className="pd-feature-grid">
        <div className="pd-feature">
          <h3>Visit preparation checklist</h3>
          <p>A few simple things to help your appointment go smoothly.</p>
          <div className="pd-checks">
            {items.map((item, i) => (
              <label className="pd-check" key={item}>
                <input type="checkbox" checked={checked.includes(i)}
                  onChange={(e) => setChecked((old) => e.target.checked ? [...old, i] : old.filter((x) => x !== i))} />
                <span>{item}</span>
              </label>
            ))}
          </div>
          <div className="pd-progress"><span style={{ width: `${checked.length / items.length * 100}%` }} /></div>
          <p style={{ marginTop: 7 }}>{checked.length} of {items.length} ready</p>
        </div>
        <div className="pd-feature">
          <h3>Add appointment to your calendar</h3>
          <p>Save your upcoming visit to Google Calendar, Apple Calendar, or another calendar app that supports .ics files.</p>
          <p><strong>{doctorLabel(appointment)}</strong><br />{fmtDay(appointment.date)} at {fmtTime(appointment.time)}</p>
          <button type="button" className="cw-btn cw-btn-primary" onClick={addToCalendar}>
            <Icon name="calendar" size={15} /> Download calendar event
          </button>
        </div>
      </div>
    </Section>
  );
}

function MyAppointments({ toast, onFind }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [confirm, setConfirm] = useState(null);

  useEffect(() => {
    let off = false;
    setRows(null); setError(false);
    listPatientAppointments()
      .then((d) => !off && setRows(d.appointments))
      .catch(() => !off && setError(true));
    return () => { off = true; };
  }, [tick]);

  const askCancel = (a) => setConfirm({
    title: "Cancel this appointment?",
    text: `${doctorLabel(a)}, ${fmtDay(a.date)} at ${fmtTime(a.time)}. The time will be released for other patients.`,
    confirmLabel: "Cancel appointment", danger: true,
    onConfirm: async () => {
      setBusyId(a.id);
      try {
        const { appointment } = await cancelAppointment(a.id);
        setRows((p) => p.map((x) => (x.id === a.id ? appointment : x)));
        toast("success", "Appointment cancelled.");
      } catch (e) {
        toast("error", e.message);
        if (e.status === 409 || e.status === 404) setTick((t) => t + 1); // it changed since this page loaded
      } finally { setBusyId(null); }
    },
  });

  if (error) return <Empty icon="alert" title="We couldn't load your appointments" text="Check your connection and try again." action={<button className="cw-btn cw-btn-primary" onClick={() => setTick((t) => t + 1)}>Try again</button>} />;
  if (!rows) return <Skeleton />;

  const upcoming = rows.filter((a) => a.status === "booked" && startsInFuture(a));
  const history = rows.filter((a) => !upcoming.includes(a)).reverse(); // newest first
  return (
    <>
      <p className="cw-summary"><strong>{upcoming.length}</strong> upcoming appointment{upcoming.length === 1 ? "" : "s"}.</p>
      {upcoming.length > 0 && <AppointmentTools appointment={upcoming[0]} />}
      <Section id="up-h" title="Upcoming appointments"
        action={<button className="cw-btn cw-btn-primary" onClick={onFind}><Icon name="plus" size={15} /> Book appointment</button>}>
        {upcoming.length
          ? <ApptTable rows={upcoming} onCancel={askCancel} busyId={busyId} />
          : <Empty title="No upcoming appointments" text="Find a doctor and book a time that suits you." action={<button className="cw-btn" onClick={onFind}>Find a doctor</button>} />}
      </Section>
      <Section id="hist-h" title="Past and cancelled">
        {history.length
          ? <ApptTable rows={history} withYear />
          : <Empty icon="clock" title="Nothing here yet" text="Completed and cancelled appointments will appear here." />}
      </Section>
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} onConfirm={() => { const f = confirm.onConfirm; setConfirm(null); f(); }} />}
    </>
  );
}

/* ---------- Page ---------- */
const NAV = [
  { id: "find", label: "Find a doctor", icon: "doctor" },
  { id: "appointments", label: "My appointments", icon: "calendar" },
  { id: "medicines", label: "Medicine reminders", icon: "clock" },
  { id: "records", label: "Health records", icon: "info" },
  { id: "firstaid", label: "First aid & emergency", icon: "alert" },
  { id: "nearby", label: "Nearby care", icon: "search" },
  { id: "tracker", label: "Daily wellness", icon: "check" },
];

export default function PatientDashboard() {
  const { user, logout } = useAuth();
  const [view, setView] = useState("find");
  const [navOpen, setNavOpen] = useState(false);
  const [findKey, setFindKey] = useState(0); // changing it resets the "Find a doctor" screen to the list
  const [toast, toastNode] = useToast();

  const goTo = (id) => { setView(id); setFindKey((k) => k + 1); setNavOpen(false); };

  return (
    <div className="cw">
      <style>{baseCss + patientCss}</style>
      <header className="cw-topbar">
        <button className="cw-iconbtn" aria-label="Open menu" aria-expanded={navOpen} onClick={() => setNavOpen(!navOpen)}><Icon name="menu" size={22} /></button>
        <Logo />
      </header>
      <aside className={"cw-side" + (navOpen ? " open" : "")}>
        <Logo />
        <nav aria-label="Patient navigation">
          {NAV.map((n) => (
            <button key={n.id} className={"cw-nav" + (view === n.id ? " active" : "")} aria-current={view === n.id ? "page" : undefined} onClick={() => goTo(n.id)}>
              <Icon name={n.icon} size={18} /> {n.label}
            </button>
          ))}
        </nav>
        <div className="cw-user">
          <div className="strong">{user.fullName}</div><div className="small">Patient</div>
          <button className="cw-nav" onClick={logout}><Icon name="logout" size={18} /> Sign out</button>
        </div>
      </aside>
      <main className="cw-main">
        <div className="cw-pagehead">
          <h1>{NAV.find((n) => n.id === view).label}</h1>
        </div>
        {view === "find"
          ? <FindDoctor key={findKey} toast={toast} onBooked={() => goTo("appointments")} />
          : view === "appointments"
            ? <MyAppointments toast={toast} onFind={() => goTo("find")} />
            : <HealthHub userId={user.id} view={view} />}
      </main>
      {toastNode}
    </div>
  );
}
