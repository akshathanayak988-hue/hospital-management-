import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";

/**
 * Example role-protected routes. Attach your real patient, doctor and admin
 * routes the same way: authenticate first, then authorize(role).
 */
const router = Router();
router.use(["/patient", "/doctor", "/admin"], authenticate); // every route below needs a login

router.get("/patient/ping", authorize("patient"), (req, res) => res.json({ ok: true, area: "patient", user: req.user }));
router.get("/doctor/ping", authorize("doctor"), (req, res) => res.json({ ok: true, area: "doctor", user: req.user }));
router.get("/admin/ping", authorize("admin"), (req, res) => res.json({ ok: true, area: "admin", user: req.user }));

export default router;
