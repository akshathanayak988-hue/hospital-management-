import { useCallback, useEffect, useRef, useState } from "react";

// Shared building blocks and base styles for every dashboard (admin, doctor, patient).
// Same tokens as the design system: navy #12304A, teal #0E7C86, 4px radius, 1px borders.

/* ---------- Icons ---------- */
const PATHS = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  doctor: "M6 3v6a4 4 0 008 0V3M10 13v2a5 5 0 0010 0v-1M20 12a2 2 0 100 4 2 2 0 000-4z",
  users: "M16 20v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 20v-1a4 4 0 00-3-3.9M16 4.1a3.5 3.5 0 010 6.8",
  calendar: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z",
  clock: "M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z",
  plus: "M12 5v14M5 12h14",
  edit: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4",
  trash: "M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  ban: "M12 21a9 9 0 100-18 9 9 0 000 18zM5.6 5.6l12.8 12.8",
  check: "M5 12.5l4.5 4.5L19 7.5",
  x: "M6 6l12 12M18 6L6 18",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4",
  menu: "M4 7h16M4 12h16M4 17h16",
  logout: "M10 4H5a1 1 0 00-1 1v14a1 1 0 001 1h5M15 8l4 4-4 4M19 12H9",
  alert: "M12 8v5M12 16.5v.5M10.3 4.2L2.8 17.5A2 2 0 004.6 20.5h14.8a2 2 0 001.8-3L13.7 4.2a2 2 0 00-3.4 0z",
  info: "M12 11v5M12 8v.5M12 21a9 9 0 100-18 9 9 0 000 18z",
  back: "M15 5l-7 7 7 7",
};
export const Icon = ({ name, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
export const Logo = () => (
  <div className="cw-logo">
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
      <rect width="34" height="34" rx="4" fill="#fff" />
      <path d="M14 7h6v7h7v6h-7v7h-6v-7H7v-6h7z" fill="#12304A" />
      <rect x="7" y="29" width="20" height="2.5" fill="#0E7C86" />
    </svg>
    <div><strong>MediSlot</strong><span>Appointments</span></div>
  </div>
);


export const Empty = ({ icon = "calendar", title, text, action }) => (
  <div className="cw-empty"><Icon name={icon} size={28} /><p className="strong">{title}</p><p className="muted">{text}</p>{action}</div>
);
export const Skeleton = () => <div className="cw-skel" aria-busy="true" aria-label="Loading">{[0, 1, 2, 3, 4].map((i) => <div key={i} />)}</div>;
export const Section = ({ id, title, action, children }) => (
  <section className="cw-section" aria-labelledby={id}>
    <div className="cw-sec-head"><h2 id={id}>{title}</h2>{action}</div>{children}
  </section>
);
export const SearchBox = ({ value, onChange, placeholder }) => (
  <label className="cw-search"><Icon name="search" />
    <input type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
  </label>
);
export const Select = ({ label, value, onChange, options }) => (
  <label className="cw-field-inline"><span>{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  </label>
);


/* ---------- Dates and appointment helpers (shared by all three dashboards) ---------- */
const p2 = (n) => String(n).padStart(2, "0");
/** Today (offset 0) or another day as YYYY-MM-DD, in the browser's local time. */
export const isoDay = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const fmtDay = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
export const fmtDate = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const fmtLongDay = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
/** True while the appointment's start time is still ahead (browser clock; the server makes the real decision). */
export const startsInFuture = (a) => new Date(`${a.date}T${a.time}:00`) > new Date();

const STATUS_META = { booked: ["Booked", "#B54708"], completed: ["Completed", "#067647"], cancelled: ["Cancelled", "#B42318"] };
export const StatusTag = ({ status }) => {
  const [label, color] = STATUS_META[status] || [status, "#5B6B7A"];
  return <span className="cw-status"><i style={{ background: color }} />{label}</span>;
};
export const doctorLabel = (a) => (a.doctorName ? `Dr. ${a.doctorName}` : "Removed doctor");

export function ConfirmDialog({ title, text, confirmLabel, danger, onConfirm, onClose }) {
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

/** const [toast, toastNode] = useToast();  toast("success" | "error" | "info", "Message");  render {toastNode} once. */
export function useToast() {
  const [msg, setMsg] = useState(null);
  const timer = useRef(null);
  const toast = useCallback((kind, text) => {
    clearTimeout(timer.current);
    setMsg({ kind, text });
    timer.current = setTimeout(() => setMsg(null), 4500);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const node = msg && (
    <div className={"cw-toast " + msg.kind} role="status" aria-live="polite">
      <Icon name={msg.kind === "error" ? "alert" : msg.kind === "info" ? "info" : "check"} />{msg.text}
    </div>
  );
  return [toast, node];
}

export const fmtTime = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

export const baseCss = `
.cw{--navy:#12304A;--navy2:#1B4263;--teal:#0E7C86;--tealdk:#0A646C;--bg:#F4F6F8;--line:#D9E0E6;--ink:#1C2B39;--muted:#5B6B7A;--red:#B42318;
font-family:"IBM Plex Sans","Segoe UI",system-ui,sans-serif;font-size:14px;line-height:1.45;color:var(--ink);background:rgba(244,246,248,.78);min-height:100vh}
.cw *,.cw *::before,.cw *::after{box-sizing:border-box}
.cw h1,.cw h2,.cw h3,.cw p{margin:0}.cw button{font:inherit}
.strong{font-weight:600}.muted{color:var(--muted)}.small{font-size:12.5px}.right{text-align:right}.nowrap{white-space:nowrap}
.cw-logo{display:flex;align-items:center;gap:10px;color:#fff}
.cw-logo div{display:flex;flex-direction:column;line-height:1.1}
.cw-logo strong{font-size:17px;letter-spacing:.2px}.cw-logo span{font-size:12px;opacity:.8}
.cw-side{position:fixed;inset:0 auto 0 0;width:232px;background:var(--navy);color:#fff;display:flex;flex-direction:column;padding:20px 12px;z-index:30}
.cw-side>.cw-logo{padding:0 8px 22px;border-bottom:1px solid rgba(255,255,255,.14);margin-bottom:14px}
.cw-side nav{display:flex;flex-direction:column;gap:2px}
.cw-nav{display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;background:none;border:0;border-left:3px solid transparent;color:#C9D6E2;text-align:left;cursor:pointer;border-radius:0 4px 4px 0}
.cw-nav:hover{background:var(--navy2);color:#fff}
.cw-nav.active{background:var(--navy2);color:#fff;border-left-color:#3FB6BF}
.cw-nav:focus-visible,.cw-iconbtn:focus-visible{outline:2px solid #3FB6BF;outline-offset:-2px}
.cw-user{margin-top:auto;padding:14px 8px 0;border-top:1px solid rgba(255,255,255,.14);color:#C9D6E2}
.cw-user .strong{color:#fff}.cw-user .cw-nav{margin-top:10px;padding-left:0;border-left:0}
.cw-topbar{display:none}
.cw-main{margin-left:232px;padding:28px clamp(16px,3vw,40px) 48px;max-width:1240px}
.cw-pagehead{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px}
.cw-pagehead h1{font-size:22px;font-weight:600;color:var(--navy)}
.cw-summary{margin-bottom:18px;color:var(--muted)}.cw-summary strong{color:var(--ink)}
.cw-section{background:#fff;border:1px solid var(--line);border-radius:4px;margin-bottom:20px}
.cw-sec-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 16px;border-bottom:1px solid var(--line)}
.cw-sec-head h2{font-size:16px;font-weight:600;color:var(--navy)}
.cw-link{display:inline-flex;align-items:center;gap:4px;background:none;border:0;color:var(--teal);cursor:pointer;padding:0;font-weight:500}
.cw-link:hover{text-decoration:underline}
.cw-banner{display:flex;align-items:center;gap:8px;margin:12px 16px 0;padding:9px 12px;background:#FFF6E5;border:1px solid #F3D9A4;border-radius:4px;color:#7A4A06}
.cw-tablewrap{overflow-x:auto}
.cw-table{width:100%;border-collapse:collapse;font-size:13.5px}
.cw-table th{background:#F8FAFB;color:var(--muted);font-weight:600;font-size:12.5px;text-align:left;padding:9px 16px;border-bottom:1px solid var(--line);white-space:nowrap}
.cw-table th.right{text-align:right}
.cw-table td,.cw-table tbody th{padding:11px 16px;border-bottom:1px solid var(--line);vertical-align:middle;background:#fff;color:var(--ink);font-size:13.5px}
.cw-table tbody tr:last-child td,.cw-table tbody tr:last-child th{border-bottom:0}
.cw-table tbody tr:hover td,.cw-table tbody tr:hover th{background:#FAFCFC}
.cw-status{display:inline-flex;align-items:center;gap:7px;font-weight:500}
.cw-status i{width:8px;height:8px;border-radius:50%;display:inline-block}
.cw-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border:1px solid var(--line);background:#fff;color:var(--ink);border-radius:4px;cursor:pointer;font-size:13px;font-weight:500}
.cw-btn:hover:not(:disabled){background:#F0F4F6}
.cw-btn:focus-visible,.cw select:focus-visible,.cw input:focus-visible,.cw-link:focus-visible{outline:2px solid var(--teal);outline-offset:2px}
.cw-btn:disabled{opacity:.5;cursor:not-allowed}
.cw-btn-primary{background:var(--teal);border-color:var(--teal);color:#fff}
.cw-btn-primary:hover:not(:disabled){background:var(--tealdk)}
.cw-btn-danger{color:var(--red);border-color:#E9B8B3}
.cw-btn-danger:hover:not(:disabled){background:#FDF1F0}
.cw-btn-dangersolid{background:var(--red);border-color:var(--red);color:#fff}
.cw-btn-dangersolid:hover{background:#912016}
.cw-filters{display:flex;gap:14px;flex-wrap:wrap;align-items:center;padding:12px 16px;border-bottom:1px solid var(--line)}
.cw-search{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:4px;padding:0 10px;flex:1 1 240px;max-width:360px;background:#fff;color:var(--muted)}
.cw-search input{border:0;outline:0;padding:8px 0;flex:1;font:inherit;color:var(--ink);background:none;min-width:0}
.cw-search:focus-within{outline:2px solid var(--teal)}
.cw-field-inline{display:flex;align-items:center;gap:8px;color:var(--muted)}
.cw select,.cw input[type=time],.cw-form input,.cw-form select{font:inherit;padding:7px 9px;border:1px solid var(--line);border-radius:4px;background:#fff;color:var(--ink)}
.cw input:disabled{background:#F1F4F6;color:#8A98A5}
.cw input[aria-invalid=true],.cw select[aria-invalid=true]{border-color:var(--red)}
.cw-check{display:inline-flex;align-items:center;gap:8px;cursor:pointer}
.cw-check input{width:16px;height:16px;accent-color:var(--teal)}
.cw-error{color:var(--red);margin-top:4px}
.cw-form{padding:16px}
.cw-formgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 20px;max-width:760px}
.cw-field{display:flex;flex-direction:column;gap:5px}
.cw-field label{font-weight:600;font-size:13px}
.cw-field input,.cw-field select{width:100%}
.cw-formbar{display:flex;justify-content:flex-end;gap:10px;padding:14px 16px;border-top:1px solid var(--line)}
.cw-form .cw-formbar{padding:18px 0 0;margin-top:20px;max-width:760px}
.cw-empty{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;padding:36px 16px;color:var(--muted)}
.cw-empty .strong{color:var(--ink)}.cw-empty .cw-btn{margin-top:8px}
.cw-skel{display:grid;gap:10px}
.cw-skel div{height:52px;background:#E6EBEF;border-radius:4px;animation:cwp 1.3s ease-in-out infinite}
@keyframes cwp{50%{opacity:.5}}
.cw-overlay{position:fixed;inset:0;background:rgba(18,48,74,.45);display:flex;align-items:center;justify-content:center;padding:16px;z-index:50}
.cw-dialog{background:#fff;border-radius:4px;max-width:440px;width:100%;padding:20px;box-shadow:0 8px 28px rgba(0,0,0,.2)}
.cw-dialog h3{font-size:16px;color:var(--navy);margin-bottom:8px}.cw-dialog p{color:var(--muted)}
.cw-dialog-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:20px;flex-wrap:wrap}
.cw-toast{position:fixed;right:20px;bottom:20px;display:flex;align-items:center;gap:8px;background:var(--navy);color:#fff;padding:11px 14px;border-radius:4px;box-shadow:0 6px 20px rgba(0,0,0,.2);z-index:60;max-width:calc(100vw - 40px);border-left:4px solid #3FB6BF}
.cw-toast.error{border-left-color:#F04438}.cw-toast.success{border-left-color:#32D583}
.cw-note{padding:12px 16px 0}
.cw-alert{display:flex;align-items:flex-start;gap:8px;margin:12px 16px 0;padding:9px 12px;background:#FEF3F2;border:1px solid #F4C7C3;border-radius:4px;color:#912018}
.cw-form textarea,.cw textarea{font:inherit;padding:7px 9px;border:1px solid var(--line);border-radius:4px;background:#fff;color:var(--ink);width:100%;resize:vertical;min-height:70px}
.cw input[type=date]{font:inherit;padding:7px 9px;border:1px solid var(--line);border-radius:4px;background:#fff;color:var(--ink)}
.cw-slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px;padding:16px}
.cw-slot{padding:8px 6px;border:1px solid var(--line);background:#fff;color:var(--ink);border-radius:4px;cursor:pointer;font-weight:500}
.cw-slot:hover:not(:disabled){border-color:var(--teal);background:#F0F8F9}
.cw-slot[aria-pressed=true]{background:var(--teal);border-color:var(--teal);color:#fff}
.cw-slot:disabled{background:#F1F4F6;color:#8A98A5;text-decoration:line-through;cursor:not-allowed}
.cw-slot:focus-visible{outline:2px solid var(--teal);outline-offset:2px}
.cw-picked{padding:12px 16px;border-top:1px solid var(--line);background:#F8FAFB}
@media (max-width:900px){
 .cw-topbar{display:flex;align-items:center;gap:12px;position:sticky;top:0;z-index:20;background:var(--navy);padding:10px 14px}
 .cw-iconbtn{background:none;border:0;color:#fff;cursor:pointer;padding:4px;display:flex}
 .cw-side{transform:translateX(-100%);transition:transform .18s ease}
 .cw-side.open{transform:none}
 .cw-main{margin-left:0;padding-top:20px}
 .hide-sm{display:none}
 .cw-formgrid{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){.cw-side{transition:none}.cw-skel div{animation:none}}
`;
