import { z } from "zod";
import { HttpError } from "./utils/http.js";
import { isRealDate } from "./utils/time.js";

export const SPECIALTIES = ["General Medicine", "Cardiology", "Dermatology", "Neurology", "Orthopaedics", "Paediatrics", "Gynaecology"];
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const str = (what) => z.string({ required_error: `Enter ${what}.`, invalid_type_error: `Enter ${what}.` });

/* ---- shared field rules (used by patient registration AND doctor management) ---- */
const fullName = str("a full name").trim().min(2, "Enter a full name.").max(100, "Use 100 characters or fewer.");
const email = str("an email address").trim().toLowerCase().email("Enter a valid email address.").max(254, "Use 254 characters or fewer.");
const phone = str("a phone number").trim().regex(/^\d{10}$/, "Enter a 10-digit phone number.");

export const passwordSchema = str("a password")
  .min(8, "Use at least 8 characters.")
  .max(72, "Use 72 characters or fewer.") // bcrypt only reads the first 72 bytes
  .regex(/[A-Za-z]/, "Include at least one letter.")
  .regex(/\d/, "Include at least one number.");

/* ---- auth ---- */
// .strict() rejects unknown keys, so a client can never send "role" and promote itself.
export const registerSchema = z.object({ fullName, email, phone, password: passwordSchema }).strict();
export const loginSchema = z.object({ email, password: str("your password").min(1, "Enter your password.").max(200) }).strict();

/* ---- doctors ---- */
const specialty = z.enum(SPECIALTIES, { errorMap: () => ({ message: "Choose a specialty from the list." }) });
const statusEnum = z.enum(["active", "inactive"], { errorMap: () => ({ message: "Status must be active or inactive." }) });

const doctorFields = z.object({
  fullName, email, phone, specialty,
  regNo: str("a registration number").trim().min(3, "Enter the medical registration number.").max(30, "Use 30 characters or fewer."),
  experience: z
    .number({ required_error: "Enter years of experience.", invalid_type_error: "Enter years of experience." })
    .int("Use a whole number.").min(0, "Enter 0 to 60 years.").max(60, "Enter 0 to 60 years."),
  // Optional, stored in the doctors table.
  qualification: str("a qualification").trim().min(2, "Enter a qualification.").max(120, "Use 120 characters or fewer.").optional(),
  consultationFee: z
    .number({ invalid_type_error: "Enter the fee as a number." })
    .min(0, "The fee can't be negative.").max(100000, "Enter a fee up to 100000.")
    .refine((v) => Math.round(v * 100) / 100 === v, "Use at most 2 decimal places.")
    .optional(),
});

export const doctorCreateSchema = doctorFields.extend({ password: passwordSchema, status: statusEnum.optional() }).strict();
export const doctorUpdateSchema = doctorFields.partial().strict()
  .refine((o) => Object.keys(o).length > 0, { message: "Provide at least one field to update." });
export const statusSchema = z.object({ status: statusEnum }).strict();

const blankToUndefined = (schema) => z.preprocess((v) => (v === "" ? undefined : v), schema.optional());
export const doctorListQuerySchema = z.object({
  search: z.string().trim().max(100, "Search is too long.").optional(),
  specialty: blankToUndefined(specialty),
  status: blankToUndefined(z.enum(["all", "active", "inactive"])),
});

const time = z.string({ required_error: "Enter a time.", invalid_type_error: "Enter a time." }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour).");
const availabilityRow = z.object({ dayName: z.enum(DAYS), on: z.boolean(), start: time, end: time }).strict();
export const availabilitySchema = z
  .object({ availability: z.array(availabilityRow, { required_error: "Provide the weekly availability." }).length(7, "Provide all 7 days.") })
  .strict()
  .superRefine((val, ctx) => {
    const seen = new Set();
    val.availability.forEach((r, i) => {
      if (seen.has(r.dayName)) ctx.addIssue({ code: "custom", path: ["availability", i, "dayName"], message: "Each day can appear only once." });
      seen.add(r.dayName);
      if (r.on && r.end <= r.start) ctx.addIssue({ code: "custom", path: ["availability", i, "end"], message: `${r.dayName}: end time must be after start time.` });
    });
  });

/* ---- appointments ---- */
export const APPT_STATUSES = ["booked", "cancelled", "completed"];
export const VISIT_TYPES = ["Consultation", "Follow-up", "Check-up", "Results"];

const apptDate = str("a date").trim().refine(isRealDate, "Enter a real date as YYYY-MM-DD.");
const idParam = (what) => str(what).trim().min(1, `Enter ${what}.`).max(64, "That id is too long.");

export const slotsQuerySchema = z.object({ doctorId: idParam("a doctor"), date: apptDate }).strict();

export const bookSchema = z.object({
  doctorId: idParam("a doctor"),
  date: apptDate,
  time,
  type: z.enum(VISIT_TYPES, { errorMap: () => ({ message: "Choose a visit type from the list." }) }).default("Consultation"),
  reason: z.string({ invalid_type_error: "Enter the reason as text." }).trim().max(200, "Use 200 characters or fewer.").optional(),
}).strict();

// Only these two are things a person can SET; "booked" is where every appointment starts.
export const appointmentStatusSchema = z.object({
  status: z.enum(["completed", "cancelled"], { errorMap: () => ({ message: "Status must be completed or cancelled." }) }),
}).strict();

export const appointmentListQuerySchema = z.object({
  status: blankToUndefined(z.enum(APPT_STATUSES, { errorMap: () => ({ message: "Status must be booked, cancelled or completed." }) })),
  from: blankToUndefined(apptDate),
  to: blankToUndefined(apptDate),
  doctorId: blankToUndefined(idParam("a doctor")),
}).strict().refine((q) => !q.from || !q.to || q.from <= q.to, { path: ["to"], message: "End date must be on or after the start date." });

/* ---- patients (admin list) ---- */
export const patientListQuerySchema = z.object({ search: z.string().trim().max(100, "Search is too long.").optional() });

/* ---- helpers ---- */
/** Returns { ok:true, data } or { ok:false, fields:{ fieldName: message } } */
export function parse(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (result.success) return { ok: true, data: result.data };
  const fields = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] ?? "_form";
    if (!fields[key]) fields[key] = issue.code === "unrecognized_keys" ? "Unexpected field in request." : issue.message;
  }
  return { ok: false, fields };
}

/** Like parse, but throws the standard 400 error. Returns the cleaned data. */
export function validate(schema, body) {
  const r = parse(schema, body);
  if (!r.ok) throw new HttpError(400, "VALIDATION_ERROR", "Please correct the highlighted fields.", r.fields);
  return r.data;
}
