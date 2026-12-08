import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { config } from "../config.js";
import { userStore } from "../store/users.js";
import { registerSchema, loginSchema, parse } from "../validators.js";
import { authenticate, setAuthCookie, clearAuthCookie, publicUser, fail } from "../middleware/auth.js";
import { ah } from "../utils/http.js";
import { hashPassword } from "../utils/password.js";
import { verifyGoogleCredential } from "../utils/google.js";
import { randomBytes } from "node:crypto";

const router = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => fail(res, 429, "RATE_LIMITED", "Too many attempts. Try again in a few minutes."),
});

// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password-1", config.bcryptRounds);

// POST /api/auth/register  (patients only; role is always "patient")
router.post("/register", limiter, ah(async (req, res) => {
  const r = parse(registerSchema, req.body);
  if (!r.ok) return fail(res, 400, "VALIDATION_ERROR", "Please correct the highlighted fields.", r.fields);
  const { fullName, email, phone, password } = r.data;

  const dupMsg = "An account with this email already exists.";
  if (await userStore.findByEmail(email)) return fail(res, 409, "EMAIL_EXISTS", dupMsg, { email: dupMsg });

  const passwordHash = await hashPassword(password);
  let user;
  try {
    user = await userStore.create({ fullName, email, phone, passwordHash, role: "patient" });
  } catch (e) {
    if (e.code === "DUPLICATE_EMAIL") return fail(res, 409, "EMAIL_EXISTS", dupMsg, { email: dupMsg });
    throw e;
  }
  setAuthCookie(res, user);
  res.status(201).json({ user: publicUser(user) });
}));

// POST /api/auth/login
router.post("/login", limiter, ah(async (req, res) => {
  const r = parse(loginSchema, req.body);
  if (!r.ok) return fail(res, 400, "VALIDATION_ERROR", "Please correct the highlighted fields.", r.fields);
  const { email, password } = r.data;

  const user = await userStore.findByEmail(email);
  const matches = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !matches || !user.active) {
    return fail(res, 401, "INVALID_CREDENTIALS", "Incorrect email or password."); // same message for every failure
  }
  setAuthCookie(res, user);
  res.json({ user: publicUser(user) });
}));

// GET /api/auth/config  (public: lets the frontend know whether to show "Continue with Google")
router.get("/config", (req, res) => res.json({ googleClientId: config.googleClientId || null }));

// POST /api/auth/google  { credential }  -> signs in (or creates a patient account for) a verified Google email
router.post("/google", limiter, ah(async (req, res) => {
  if (!config.googleClientId) return fail(res, 503, "GOOGLE_DISABLED", "Google sign-in is not set up on this server.");
  let g;
  try {
    g = await verifyGoogleCredential(req.body?.credential);
  } catch (e) {
    if (e.code === "GOOGLE_UNREACHABLE") return fail(res, 502, "GOOGLE_UNREACHABLE", "Could not reach Google. Try again.");
    return fail(res, 401, "BAD_GOOGLE_TOKEN", "Google sign-in failed. Try again.");
  }
  let user = await userStore.findByEmail(g.email);
  if (user && !user.active) return fail(res, 401, "INVALID_CREDENTIALS", "This account is disabled.");
  if (!user) {
    // New patient. Random unusable password (they can only sign in with Google); placeholder phone because the schema requires one.
    const passwordHash = await hashPassword(randomBytes(24).toString("base64url") + "aA1");
    try {
      user = await userStore.create({ fullName: g.name, email: g.email, phone: "0000000000", passwordHash, role: "patient" });
    } catch (e) {
      if (e.code !== "DUPLICATE_EMAIL") throw e;
      user = await userStore.findByEmail(g.email);
    }
  }
  setAuthCookie(res, user);
  res.json({ user: publicUser(user) });
}));

// POST /api/auth/logout
router.post("/logout", (req, res) => {
  clearAuthCookie(res);
  res.status(204).end();
});

// GET /api/auth/me
router.get("/me", authenticate, (req, res) => res.json({ user: req.user }));

export default router;
