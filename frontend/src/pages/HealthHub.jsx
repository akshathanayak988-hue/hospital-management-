import { useEffect, useMemo, useState } from "react";
import { Section, Empty } from "../components/ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const keyFor = (userId, name) => `medislot:${userId}:${name}`;
function readStore(key, fallback) {
  try { const value = JSON.parse(localStorage.getItem(key)); return value ?? fallback; }
  catch { return fallback; }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Private browsing or storage limits: keep the current session usable. */ }
}
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dayIndex = () => (new Date().getDay() + 6) % 7;

function MedicineReminders({ userId }) {
  const storageKey = keyFor(userId, "medicines");
  const logKey = keyFor(userId, "medicine-log");
  const [medicines, setMedicines] = useState(() => readStore(storageKey, []));
  const [logs, setLogs] = useState(() => readStore(logKey, {}));
  const [name, setName] = useState("");
  const [dose, setDose] = useState("");
  const [time, setTime] = useState("08:00");
  const [instructions, setInstructions] = useState("");
  const [days, setDays] = useState([0, 1, 2, 3, 4, 5, 6]);
  const [permission, setPermission] = useState(() => ("Notification" in window ? Notification.permission : "unsupported"));
  const [message, setMessage] = useState("");

  useEffect(() => writeStore(storageKey, medicines), [storageKey, medicines]);
  useEffect(() => writeStore(logKey, logs), [logKey, logs]);

  const today = todayKey();
  const todayLogs = logs[today] || {};
  const dueToday = medicines.filter((m) => m.days.includes(dayIndex()));
  const requestPermission = async () => {
    if (!("Notification" in window)) { setMessage("This browser does not support notifications."); return; }
    const result = await Notification.requestPermission();
    setPermission(result);
    setMessage(result === "granted" ? "Notifications enabled. Keep MediSlot open for scheduled reminders." : "Notifications were not enabled. You can change this in browser settings.");
  };

  // Browser notifications are checked while this page is open. A normal website cannot guarantee
  // alarms after the browser is closed; that requires a native app or configured push service.
  useEffect(() => {
    const check = () => {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      medicines.forEach((m) => {
        if (!m.days.includes((now.getDay() + 6) % 7) || m.time !== hhmm) return;
        const stamp = `${todayKey()}-${hhmm}`;
        const sentKey = `${m.id}:${stamp}`;
        const sent = readStore(keyFor(userId, "notified"), {});
        if (sent[sentKey]) return;
        try {
          new Notification(`Medicine reminder: ${m.name}`, { body: `${m.dose}${m.instructions ? ` · ${m.instructions}` : ""}`, tag: sentKey });
          writeStore(keyFor(userId, "notified"), { ...sent, [sentKey]: true });
        } catch { /* Notification permission may have changed. */ }
      });
    };
    check();
    const timer = window.setInterval(check, 15000);
    return () => window.clearInterval(timer);
  }, [medicines, userId]);

  const addMedicine = (e) => {
    e.preventDefault();
    if (!name.trim() || !dose.trim() || !days.length) return;
    setMedicines((old) => [...old, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: name.trim(), dose: dose.trim(), time, instructions: instructions.trim(), days }]);
    setName(""); setDose(""); setInstructions("");
    setMessage("Medicine reminder saved on this device.");
  };
  const mark = (id, status) => setLogs((old) => ({ ...old, [today]: { ...(old[today] || {}), [id]: status } }));
  const addToPhoneCalendar = (medicine) => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    while (!medicine.days.includes((start.getDay() + 6) % 7)) start.setDate(start.getDate() + 1);
    const [hour, minute] = medicine.time.split(":").map(Number);
    start.setHours(hour, minute, 0, 0);
    const stamp = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") +
      String(d.getDate()).padStart(2, "0") + "T" + String(d.getHours()).padStart(2, "0") +
      String(d.getMinutes()).padStart(2, "0") + "00";
    const escapeIcs = (v) => String(v || "").replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\n/g, "\\n");
    const byDay = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
    const daysRule = medicine.days.slice().sort((a, b) => a - b).map((d) => byDay[d]).join(",");
    const description = `${medicine.dose}${medicine.instructions ? " - " + medicine.instructions : ""}`;
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "CALSCALE:GREGORIAN", "PRODID:-//MediSlot//Medicine Reminder//EN",
      "BEGIN:VEVENT", `UID:${medicine.id}@medislot`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`,
      `DTSTART:${stamp(start)}`, `RRULE:FREQ=WEEKLY;BYDAY=${daysRule}`,
      `SUMMARY:${escapeIcs("Medicine: " + medicine.name)}`, `DESCRIPTION:${escapeIcs(description)}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:PT0M", `DESCRIPTION:${escapeIcs("Medicine reminder: " + medicine.name)}`, "END:VALARM",
      "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `medislot-${medicine.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Section id="med-add" title="Add a medicine reminder" action={<button className="cw-btn" type="button" onClick={requestPermission}>Enable notifications</button>}>
        <form className="cw-form" onSubmit={addMedicine}>
          <div className="cw-formgrid">
            <div className="cw-field"><label htmlFor="med-name">Medicine name</label><input id="med-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Medicine name" /></div>
            <div className="cw-field"><label htmlFor="med-dose">Dose</label><input id="med-dose" required value={dose} onChange={(e) => setDose(e.target.value)} placeholder="As prescribed" /></div>
            <div className="cw-field"><label htmlFor="med-time">Reminder time</label><input id="med-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></div>
            <div className="cw-field"><label htmlFor="med-instructions">Instructions (optional)</label><input id="med-instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. After food" /></div>
          </div>
          <div style={{ margin: "14px 0" }}>
            <strong style={{ display: "block", marginBottom: 8 }}>Repeat on</strong>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {DAYS.map((day, i) => <label className="cw-check" key={day}><input type="checkbox" checked={days.includes(i)} onChange={(e) => setDays((old) => e.target.checked ? [...old, i].sort() : old.filter((x) => x !== i))} />{day}</label>)}
            </div>
          </div>
          <button className="cw-btn cw-btn-primary" type="submit" disabled={!days.length}>Save reminder</button>
          {message && <p className="cw-note" role="status">{message}</p>}
          <p className="cw-note muted">Use the dose and schedule provided by your healthcare professional. Reminders are stored in this browser on this device.</p>
        </form>
      </Section>
      <Section id="med-list" title={`Your medicines (${medicines.length})`}>
        {!medicines.length ? <Empty title="No medicine reminders yet" text="Add a medicine above to create your first reminder." /> :
          <div className="cw-tablewrap"><table className="cw-table"><thead><tr><th>Medicine</th><th>Time</th><th>Days</th><th>Today's status</th><th></th></tr></thead>
            <tbody>{medicines.map((m) => <tr key={m.id}>
              <td><strong>{m.name}</strong><div className="muted small">{m.dose}{m.instructions ? ` · ${m.instructions}` : ""}</div></td>
              <td>{m.time}</td><td>{m.days.map((d) => DAYS[d]).join(", ")}</td>
              <td>{todayLogs[m.id] || (dueToday.includes(m) ? "Due" : "Not scheduled")}</td>
              <td className="right nowrap">
                {dueToday.includes(m) && <button className="cw-btn cw-btn-primary" onClick={() => mark(m.id, "Taken")}>Taken</button>}{" "}
                <button className="cw-btn" onClick={() => addToPhoneCalendar(m)}>Add to phone calendar</button>{" "}
                <button className="cw-btn cw-btn-danger" onClick={() => setMedicines((old) => old.filter((x) => x.id !== m.id))}>Remove</button>
              </td>
            </tr>)}</tbody></table></div>}
        <p className="cw-note muted">Notification status: {permission === "granted" ? "Enabled" : permission === "denied" ? "Blocked in browser settings" : permission === "unsupported" ? "Not supported by this browser" : "Not enabled"}.</p>
        <p className="cw-note muted">For phone alerts, choose “Add to phone calendar” and import the downloaded calendar event into your phone calendar. The calendar app can then provide its own notifications. MediSlot browser notifications work while this page is open; alarms from a closed browser are not guaranteed.</p>
      </Section>
    </>
  );
}

function HealthRecords({ userId }) {
  const storageKey = keyFor(userId, "records");
  const [records, setRecords] = useState(() => readStore(storageKey, []));
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("Prescription");
  const [date, setDate] = useState(todayKey());
  const [notes, setNotes] = useState("");
  useEffect(() => writeStore(storageKey, records), [storageKey, records]);
  const add = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setRecords((old) => [{ id: Date.now(), title: title.trim(), kind, date, notes: notes.trim() }, ...old]);
    setTitle(""); setNotes("");
  };
  return <>
    <Section id="record-add" title="Add a health record">
      <form className="cw-form" onSubmit={add}>
        <div className="cw-formgrid">
          <div className="cw-field"><label htmlFor="record-title">Record title</label><input id="record-title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Blood test" /></div>
          <div className="cw-field"><label htmlFor="record-kind">Record type</label><select id="record-kind" value={kind} onChange={(e) => setKind(e.target.value)}><option>Prescription</option><option>Lab report</option><option>Vaccination</option><option>Allergy note</option><option>Other</option></select></div>
          <div className="cw-field"><label htmlFor="record-date">Date</label><input id="record-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="cw-field" style={{ gridColumn: "1 / -1" }}><label htmlFor="record-notes">Notes</label><textarea id="record-notes" rows="3" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Add a short summary or details…" /></div>
        </div>
        <button className="cw-btn cw-btn-primary" type="submit">Save health record</button>
        <p className="cw-note muted">These notes are stored locally in this browser only. Do not enter information on a shared device.</p>
      </form>
    </Section>
    <Section id="record-list" title={`Saved records (${records.length})`}>
      {!records.length ? <Empty title="No records saved" text="Your saved record notes will appear here." /> :
        <div className="cw-tablewrap"><table className="cw-table"><thead><tr><th>Title</th><th>Type</th><th>Date</th><th>Notes</th><th></th></tr></thead><tbody>
          {records.map((r) => <tr key={r.id}><td><strong>{r.title}</strong></td><td>{r.kind}</td><td>{r.date}</td><td>{r.notes || "—"}</td><td><button className="cw-btn cw-btn-danger" onClick={() => setRecords((old) => old.filter((x) => x.id !== r.id))}>Delete</button></td></tr>)}
        </tbody></table></div>}
    </Section>
  </>;
}

const FIRST_AID = [
  ["Heavy bleeding", "Call emergency services. Apply firm, steady pressure with clean cloth or gauze. Keep the person still and warm. Do not remove an object embedded in a wound."],
  ["Burns", "Cool the burn under cool running water for 20 minutes if possible. Remove jewellery near the area if it is not stuck. Do not apply ice, butter, toothpaste or creams. Seek urgent care for serious burns."],
  ["Suspected fracture", "Keep the injured area still and supported in the position found. Do not try to straighten it or push a bone back. Get medical help."],
  ["Choking", "If the person cannot breathe, speak or cough effectively, call emergency services and get immediate first-aid help from someone trained. If they become unresponsive, begin CPR if trained and follow dispatcher instructions."],
  ["Seizure", "Protect the person from nearby hazards, cushion their head, and time the seizure. Do not restrain them or put anything in their mouth. Turn them onto their side when safe and seek emergency help for a first seizure, prolonged seizure, injury or breathing difficulty."],
  ["Possible stroke", "Call emergency services immediately. Note when symptoms began. Use FAST: face drooping, arm weakness, speech difficulty, time to get emergency help. Do not give food, drink or medication."],
  ["Snake bite", "Move away from the snake and keep the person calm and still. Remove tight items near the bite. Keep the affected limb still and get emergency medical care immediately. Do not cut, suck, ice or apply a tourniquet."],
  ["Drowning", "Call emergency services. Do not enter the water unless it is safe and you are trained. Once the person is out, check breathing and follow dispatcher instructions; begin CPR if trained."],
];
function FirstAid() {
  const [open, setOpen] = useState(0);
  return <Section id="aid" title="First-aid quick guide">
    <p className="cw-note">For emergencies in India, call <strong>112</strong>. First aid is temporary support, not a replacement for professional medical care.</p>
    <div style={{ padding: 16, display: "grid", gap: 10 }}>
      {FIRST_AID.map(([title, body], i) => <div key={title} style={{ border: "1px solid var(--line)", borderRadius: 5 }}>
        <button type="button" className="cw-nav" style={{ color: "var(--ink)", border: 0, padding: 12, width: "100%", justifyContent: "space-between" }} aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}><strong>{title}</strong><span>{open === i ? "−" : "+"}</span></button>
        {open === i && <p style={{ padding: "0 12px 12px", lineHeight: 1.6, margin: 0 }}>{body}</p>}
      </div>)}
    </div>
    <p className="cw-note muted">This guide is general information. Follow emergency dispatcher instructions and local clinical guidance.</p>
  </Section>;
}

function NearbyCare() {
  const [place, setPlace] = useState("");
  const query = encodeURIComponent(place.trim() || "hospitals near me");
  const pharmacy = encodeURIComponent(place.trim() ? `pharmacies near ${place.trim()}` : "pharmacies near me");
  return <Section id="nearby" title="Find nearby healthcare">
    <div className="cw-form">
      <p>Search hospitals, clinics and pharmacies in your area using Google Maps.</p>
      <div className="cw-field"><label htmlFor="nearby-place">Area or city (optional)</label><input id="nearby-place" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Mysuru" /></div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
        <a className="cw-btn cw-btn-primary" href={`https://www.google.com/maps/search/${query}`} target="_blank" rel="noreferrer">Find hospitals</a>
        <a className="cw-btn" href={`https://www.google.com/maps/search/${pharmacy}`} target="_blank" rel="noreferrer">Find pharmacies</a>
      </div>
      <p className="cw-note muted">Map results, availability and opening hours are provided by Google Maps and may need verification before travelling. For an emergency, call 112.</p>
    </div>
  </Section>;
}

function HealthTracker({ userId }) {
  const storageKey = keyFor(userId, "water");
  const [data, setData] = useState(() => readStore(storageKey, { date: todayKey(), glasses: 0 }));
  const today = todayKey();
  const glasses = data.date === today ? data.glasses : 0;
  useEffect(() => { if (data.date !== today) setData({ date: today, glasses: 0 }); }, [today, data.date]);
  useEffect(() => writeStore(storageKey, data), [storageKey, data]);
  return <Section id="tracker" title="Daily wellness tracker">
    <div className="pd-feature-grid">
      <div className="pd-feature">
        <h3>Water tracker</h3>
        <p>Keep a simple count of glasses of water you drink. This is a personal log, not a prescribed hydration target.</p>
        <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "14px 0" }}><strong style={{ fontSize: 30 }}>{glasses}</strong><span className="muted">glasses logged today</span></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="cw-btn cw-btn-primary" onClick={() => setData({ date: today, glasses: glasses + 1 })}>+ Add a glass</button>
          <button className="cw-btn" disabled={!glasses} onClick={() => setData({ date: today, glasses: Math.max(0, glasses - 1) })}>Undo</button>
          <button className="cw-btn" onClick={() => setData({ date: today, glasses: 0 })}>Reset</button>
        </div>
      </div>
      <div className="pd-feature">
        <h3>Daily check-in</h3>
        <p>Use this space to reflect on how you are feeling and bring relevant notes to your next appointment.</p>
        <p className="muted small">For health concerns or symptoms, contact a qualified healthcare professional rather than relying on this tracker.</p>
      </div>
    </div>
  </Section>;
}

export default function HealthHub({ userId, view }) {
  if (view === "medicines") return <MedicineReminders userId={userId} />;
  if (view === "records") return <HealthRecords userId={userId} />;
  if (view === "firstaid") return <FirstAid />;
  if (view === "nearby") return <NearbyCare />;
  if (view === "tracker") return <HealthTracker userId={userId} />;
  return null;
}
