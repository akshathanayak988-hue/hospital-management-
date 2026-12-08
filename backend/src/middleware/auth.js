import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { userStore } from "../store/users.js";

export const COOKIE_NAME = "cw_token";

const cookieOptions = {
  httpOnly: true,                 // JavaScript in the browser cannot read the token
  secure: config.isProd,          // HTTPS only in production
  sameSite: "lax",                // blocks cross-site form posts
  path: "/",
};

export const fail = (res, status, code, message, fields) =>
  res.status(status).json({ error: { code, message, ...(fields ? { fields } : {}) } });

/** Never send the password hash to the client. */
export const publicUser = (u) => ({ id: u.id, fullName: u.fullName, email: u.email, phone: u.phone, role: u.role });

export function setAuthCookie(res, user) {
  const token = jwt.sign({ role: user.role }, config.jwtSecret, {
    subject: user.id, expiresIn: config.tokenTtl, algorithm: "HS256",
  });
  res.cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: config.cookieMaxAgeMs });
}
export const clearAuthCookie = (res) => res.clearCookie(COOKIE_NAME, cookieOptions);

/** Requires a valid login. Loads the user fresh, so deactivated accounts are locked out at once. */
export async function authenticate(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    const user = await userStore.findById(payload.sub);
    if (!user || !user.active) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
    if (Date.now() / 1000 - (payload.iat || 0) > config.renewAfterSec) setAuthCookie(res, user); // sliding session
    req.user = publicUser(user); // role comes from the store, never from the token
    next();
  } catch {
    clearAuthCookie(res);
    return fail(res, 401, "UNAUTHENTICATED", "Your session has expired. Sign in again.");
  }
}

/** Use after authenticate: authorize("admin") or authorize("doctor", "admin") */
export const authorize = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role)
    ? next()
    : fail(res, 403, "FORBIDDEN", "You don't have permission to access this.");
