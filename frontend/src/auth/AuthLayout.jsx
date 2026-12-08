import { useState } from "react";

const Logo = () => (
  <div className="au-logo">
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
      <rect width="34" height="34" rx="4" fill="#fff" />
      <path d="M14 7h6v7h7v6h-7v7h-6v-7H7v-6h7z" fill="#12304A" />
      <rect x="7" y="29" width="20" height="2.5" fill="#0E7C86" />
    </svg>
    <div><strong>MediSlot</strong><span>Appointments</span></div>
  </div>
);

/** Defined at top level so inputs keep focus while typing. */
export function TextField({ id, label, error, hint, ...props }) {
  return (
    <div className="au-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={!!error} aria-describedby={error ? id + "-e" : hint ? id + "-h" : undefined} {...props} />
      {hint && !error && <p className="au-hint" id={id + "-h"}>{hint}</p>}
      {error && <p className="au-error" id={id + "-e"}>{error}</p>}
    </div>
  );
}

export function PasswordField({ id, label, error, hint, ...props }) {
  const [show, setShow] = useState(false);
  return (
    <div className="au-field">
      <label htmlFor={id}>{label}</label>
      <div className="au-pw">
        <input id={id} type={show ? "text" : "password"} aria-invalid={!!error}
          aria-describedby={error ? id + "-e" : hint ? id + "-h" : undefined} {...props} />
        <button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? "Hide" : "Show"}</button>
      </div>
      {hint && !error && <p className="au-hint" id={id + "-h"}>{hint}</p>}
      {error && <p className="au-error" id={id + "-e"}>{error}</p>}
    </div>
  );
}

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="au">
      <style>{css}</style>
      <aside className="au-brand">
        <Logo />
        <p>Book appointments with our doctors and keep track of your visits in one place.</p>
      </aside>
      <main className="au-panel">
        <div className="au-formwrap">
          <div className="au-mobilelogo"><Logo /></div>
          <h1>{title}</h1>
          <p className="au-sub">{subtitle}</p>
          {children}
          <p className="au-footer">{footer}</p>
        </div>
      </main>
    </div>
  );
}

const css = `
.au{--navy:#12304A;--teal:#0E7C86;--tealdk:#0A646C;--line:#D9E0E6;--ink:#1C2B39;--muted:#5B6B7A;--red:#B42318;
display:grid;grid-template-columns:minmax(300px,420px) 1fr;min-height:100vh;font-family:"IBM Plex Sans","Segoe UI",system-ui,sans-serif;font-size:14px;line-height:1.45;color:var(--ink);background:rgba(244,246,248,.78)}
.au *,.au *::before,.au *::after{box-sizing:border-box}.au h1,.au p{margin:0}
.au-brand{background:var(--navy);color:#fff;padding:36px 32px;display:flex;flex-direction:column;gap:20px}
.au-brand p{color:#C9D6E2;max-width:30ch;font-size:15px}
.au-logo{display:flex;align-items:center;gap:10px;color:#fff}.au-logo div{display:flex;flex-direction:column;line-height:1.1}
.au-logo strong{font-size:17px}.au-logo span{font-size:12px;opacity:.8}
.au-mobilelogo{display:none;background:var(--navy);padding:12px 14px;border-radius:4px;margin-bottom:20px}
.au-panel{display:flex;align-items:center;justify-content:center;padding:32px 20px}
.au-formwrap{width:100%;max-width:400px;background:rgba(255,255,255,.96);border:1px solid var(--line);border-radius:4px;padding:28px}
.au-formwrap h1{font-size:22px;font-weight:600;color:var(--navy)}
.au-sub{color:var(--muted);margin:4px 0 20px}
.au-field{display:flex;flex-direction:column;gap:5px;margin-bottom:14px}
.au-field label{font-weight:600;font-size:13px}
.au input{font:inherit;width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:4px;background:#fff;color:var(--ink)}
.au input:focus-visible,.au button:focus-visible,.au a:focus-visible{outline:2px solid var(--teal);outline-offset:2px}
.au input[aria-invalid=true]{border-color:var(--red)}
.au-pw{position:relative}.au-pw input{padding-right:62px}
.au-pw button{position:absolute;right:4px;top:4px;bottom:4px;padding:0 10px;background:none;border:0;color:var(--teal);font:inherit;font-weight:500;cursor:pointer}
.au-hint{color:var(--muted);font-size:12.5px}.au-error{color:var(--red);font-size:12.5px}
.au-alert{display:block;margin-bottom:14px;padding:9px 12px;background:#FDF1F0;border:1px solid #E9B8B3;border-radius:4px;color:#7A1C14}
.au-submit{width:100%;padding:10px;margin-top:6px;background:var(--teal);color:#fff;border:1px solid var(--teal);border-radius:4px;font:inherit;font-weight:600;cursor:pointer}
.au-submit:hover:not(:disabled){background:var(--tealdk)}.au-submit:disabled{opacity:.6;cursor:not-allowed}
.au-footer{margin-top:18px;color:var(--muted);text-align:center}.au-footer a{color:var(--teal);font-weight:500}
@media (max-width:860px){.au{grid-template-columns:1fr}.au-brand{display:none}.au-mobilelogo{display:block}.au-panel{align-items:flex-start}}
`;
