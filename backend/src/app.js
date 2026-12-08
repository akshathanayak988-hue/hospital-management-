import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { config } from "./config.js";
import { fail } from "./middleware/auth.js";
import authRoutes from "./routes/auth.js";
import protectedRoutes from "./routes/protected.js";
import doctorRoutes from "./routes/doctors.js";
import appointmentRoutes from "./routes/appointments.js";
import patientRoutes from "./routes/patients.js";
import { HttpError } from "./utils/http.js";

const app = express();
if (config.isProd) app.set("trust proxy", 1); // correct client IPs for rate limiting behind a proxy

app.use(helmet());
// Allowed browser origins: CLIENT_ORIGIN, plus (development only) any localhost / 127.0.0.1 port, since Vite moves to
// another port when 5173 is busy and people open the site as either localhost or 127.0.0.1.
const localDev = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || config.clientOrigins.includes(origin) || (!config.isProd && localDev.test(origin))),
  credentials: true,
}));
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

app.get("/api/health", (req, res) => res.json({ ok: true }));
app.use("/api/auth", authRoutes);
app.use("/api/doctors", doctorRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/patients", patientRoutes);
app.use("/api", protectedRoutes);

app.use((req, res) => fail(res, 404, "NOT_FOUND", "Route not found."));
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return fail(res, err.status, err.code, err.message, err.fields);
  if (err.type === "entity.parse.failed") return fail(res, 400, "BAD_JSON", "Request body must be valid JSON.");
  if (err.type === "entity.too.large") return fail(res, 413, "TOO_LARGE", "Request body is too large.");
  console.error(err);
  fail(res, 500, "SERVER_ERROR", "Something went wrong. Try again.");
});

export default app;
