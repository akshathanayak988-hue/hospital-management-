// Default: same-origin "/api" (the Vite dev server proxies it to the backend on port 5000, see vite.config.js).
// For a separately hosted backend, set VITE_API_URL (e.g. https://api.example.com) at build time.
const BASE = ((typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) || "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || "Something went wrong. Try again.");
    this.status = status;
    this.code = body?.error?.code;
    this.fields = body?.error?.fields || {};
  }
}

/** credentials: "include" sends the login cookie with every request. */
export async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: { code: "NETWORK", message: "Can't reach the server. Make sure the backend is running (npm run dev in medislot/backend) and try again." } });
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
