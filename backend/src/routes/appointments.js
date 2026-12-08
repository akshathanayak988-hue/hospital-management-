import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import { ah } from "../utils/http.js";
import {
  validate, slotsQuerySchema, bookSchema, appointmentStatusSchema, appointmentListQuerySchema,
} from "../validators.js";
import * as appointments from "../services/appointments.js";

const router = Router();
router.use(authenticate); // every appointment route needs a login

// GET /api/appointments/slots?doctorId=...&date=2026-12-10
// Any signed-in user. Shows which times are free; never who booked them.
router.get("/slots", ah(async (req, res) => {
  res.json(await appointments.getSlots(validate(slotsQuerySchema, req.query)));
}));

// POST /api/appointments   (patient) { doctorId, date, time, type?, reason? }
// The patient is the signed-in user. 409 SLOT_TAKEN if someone else got the slot first.
router.post("/", authorize("patient"), ah(async (req, res) => {
  const body = validate(bookSchema, req.body);
  res.status(201).json({ appointment: await appointments.book(req.user, body) });
}));

// GET /api/appointments/patient?status=booked&from=...&to=...   (patient: only their own)
router.get("/patient", authorize("patient"), ah(async (req, res) => {
  const list = await appointments.listForPatient(req.user.id, validate(appointmentListQuerySchema, req.query));
  res.json({ appointments: list, count: list.length });
}));

// GET /api/appointments/doctor?status=booked&from=...&to=...   (doctor: only their own)
router.get("/doctor", authorize("doctor"), ah(async (req, res) => {
  const list = await appointments.listForDoctor(req.user.id, validate(appointmentListQuerySchema, req.query));
  res.json({ appointments: list, count: list.length });
}));

// GET /api/appointments?doctorId=...&status=...&from=...&to=...   (admin: everything)
router.get("/", authorize("admin"), ah(async (req, res) => {
  const list = await appointments.listAll(validate(appointmentListQuerySchema, req.query));
  res.json({ appointments: list, count: list.length });
}));

// POST /api/appointments/:id/cancel   (patient: own, doctor: own, admin: any)
router.post("/:id/cancel", ah(async (req, res) => {
  res.json({ appointment: await appointments.cancel(req.user, req.params.id) });
}));

// PATCH /api/appointments/:id/status   (doctor: own, admin: any)   { "status": "completed" | "cancelled" }
router.patch("/:id/status", authorize("doctor", "admin"), ah(async (req, res) => {
  const { status } = validate(appointmentStatusSchema, req.body);
  res.json({ appointment: await appointments.setStatus(req.user, req.params.id, status) });
}));

export default router;
