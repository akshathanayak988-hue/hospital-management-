import { config } from "../config.js";

/**
 * Verifies a Google Sign-In ID token (the "credential" the browser gets from Google).
 * Google's tokeninfo endpoint checks the signature and expiry for us; we then check it was issued for THIS app
 * (aud), by Google (iss) and that the email is verified. Returns { email, name } or throws Error with code "BAD_GOOGLE_TOKEN".
 */
export async function verifyGoogleCredential(credential) {
  const bad = (m) => Object.assign(new Error(m), { code: "BAD_GOOGLE_TOKEN" });
  if (typeof credential !== "string" || credential.length < 20 || credential.length > 4096) throw bad("Invalid token.");
  let res;
  try {
    res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, { signal: AbortSignal.timeout(8000) });
  } catch {
    throw Object.assign(new Error("Could not reach Google."), { code: "GOOGLE_UNREACHABLE" });
  }
  if (!res.ok) throw bad("Google rejected the token.");
  const t = await res.json().catch(() => null);
  if (!t) throw bad("Unreadable token.");
  if (t.aud !== config.googleClientId) throw bad("Token was issued for a different app.");
  if (!["accounts.google.com", "https://accounts.google.com"].includes(t.iss)) throw bad("Wrong token issuer.");
  if (String(t.email_verified) !== "true" || !t.email) throw bad("Google email is not verified.");
  if (Number(t.exp) * 1000 < Date.now()) throw bad("Token expired.");
  return { email: String(t.email).trim().toLowerCase(), name: String(t.name || t.email.split("@")[0]).trim().slice(0, 80) };
}
