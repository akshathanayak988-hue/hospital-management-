import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import { ah, HttpError } from "../utils/http.js";
import {
  validate, SPECIALTIES, doctorListQuerySchema, doctorCreateSchema, doctorUpdateSchema, statusSchema, availabilitySchema,
} from "../validators.js";
import * as doctors from "../services/doctors.js";

const router = Router();
router.use(authenticate); // every doctor route needs a login

const isAdmin = (req) => req.user.role === "admin";
const adminOnly = authorize("admin");

// GET /api/doctors/specializations   -> the list used by filters and forms (single source of truth)
router.get("/specializations", (req, res) => res.json({ specializations: SPECIALTIES }));

// GET /api/doctors?search=meera&specialty=Cardiology&status=all
// Patients and doctors only ever see active doctors; `status` is honoured for admins only.
router.get("/", ah(async (req, res) => {
  const query = validate(doctorListQuerySchema, req.query);
  const list = await doctors.listDoctors(query, isAdmin(req));
  res.json({ doctors: list, count: list.length });
}));

// GET /api/doctors/:id
router.get("/:id", ah(async (req, res) => {
  res.json({ doctor: await doctors.getDoctor(req.params.id, isAdmin(req)) });
}));

// POST /api/doctors   (admin) creates the doctor's login and profile
router.post("/", adminOnly, ah(async (req, res) => {
  const body = validate(doctorCreateSchema, req.body);
  res.status(201).json({ doctor: await doctors.createDoctor(body) });
}));

// PATCH /api/doctors/:id   (admin) send only the fields to change
router.patch("/:id", adminOnly, ah(async (req, res) => {
  const body = validate(doctorUpdateSchema, req.body);
  res.json({ doctor: await doctors.updateDoctor(req.params.id, body) });
}));

// PATCH /api/doctors/:id/status   (admin) { "status": "inactive" } deactivates, "active" reactivates
router.patch("/:id/status", adminOnly, ah(async (req, res) => {
  const { status } = validate(statusSchema, req.body);
  res.json({ doctor: await doctors.setStatus(req.params.id, status) });
}));

// DELETE /api/doctors/:id   (admin) permanent; prefer deactivating
router.delete("/:id", adminOnly, ah(async (req, res) => {
  await doctors.removeDoctor(req.params.id);
  res.status(204).end();
}));

// GET /api/doctors/:id/availability
router.get("/:id/availability", ah(async (req, res) => {
  const doctor = await doctors.getDoctor(req.params.id, isAdmin(req));
  res.json({ availability: doctor.availability });
}));

// PUT /api/doctors/:id/availability   (admin, or the doctor changing their own)
router.put("/:id/availability", authorize("admin", "doctor"), ah(async (req, res) => {
  if (!isAdmin(req) && req.user.id !== req.params.id) {
    throw new HttpError(403, "FORBIDDEN", "You can only change your own availability.");
  }
  const { availability } = validate(availabilitySchema, req.body);
  res.json({ availability: await doctors.setAvailability(req.params.id, availability) });
}));

export default router;
