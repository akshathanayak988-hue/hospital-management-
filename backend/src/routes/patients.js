import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import { ah } from "../utils/http.js";
import { validate, patientListQuerySchema } from "../validators.js";
import * as patients from "../services/patients.js";

const router = Router();
router.use(authenticate, authorize("admin")); // patients' contact details are for admins only

// GET /api/patients?search=asha   (admin) -> { patients: [{ id, name, email, phone, active, registered }], count }
router.get("/", ah(async (req, res) => {
  const list = await patients.listPatients(validate(patientListQuerySchema, req.query));
  res.json({ patients: list, count: list.length });
}));

export default router;
