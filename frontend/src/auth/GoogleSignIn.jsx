import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "./AuthContext";

const GSI_URL = "https://accounts.google.com/gsi/client";
let gsiPromise;
const loadGsi = () => (gsiPromise ||= new Promise((resolve, reject) => {
  if (window.google?.accounts?.id) return resolve();
  const s = document.createElement("script");
  s.src = GSI_URL; s.async = true; s.defer = true;
  s.onload = resolve;
  s.onerror = () => { gsiPromise = null; reject(new Error("Could not load Google sign-in.")); };
  document.head.appendChild(s);
}));

/** "Continue with Google". Renders nothing until the server reports a Google client ID, so it is safe to always include. */
export default function GoogleSignIn({ onError }) {
  const { loginWithGoogle } = useAuth();
  const box = useRef(null);
  const [clientId, setClientId] = useState(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let alive = true;
    api("/auth/config").then((d) => alive && setClientId(d.googleClientId)).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!clientId || !box.current) return undefined;
    let alive = true;
    const w = Math.min(400, Math.max(200, Math.floor(box.current.parentElement.clientWidth || 340)));
    loadGsi().then(() => {
      if (!alive || !box.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async ({ credential }) => {
          try { await loginWithGoogle(credential); } // success sets the user, which redirects the page
          catch (e) { onError?.(e.message); }
        },
      });
      box.current.innerHTML = "";
      window.google.accounts.id.renderButton(box.current, { theme: "outline", size: "large", text: "continue_with", shape: "rectangular", width: w });
      setWidth(w);
    }).catch((e) => onError?.(e.message));
    return () => { alive = false; };
  }, [clientId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!clientId) return null;
  return (
    <div className="au-google" style={{ marginTop: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#5B6B7A", fontSize: 12.5, marginBottom: 12 }}>
        <span style={{ flex: 1, height: 1, background: "#D9E0E6" }} />or<span style={{ flex: 1, height: 1, background: "#D9E0E6" }} />
      </div>
      <div ref={box} style={{ display: "flex", justifyContent: "center", minHeight: width ? 44 : 0 }} />
    </div>
  );
}
