// Import this FIRST in every test file. It makes the tests run in memory mode, so they never touch your real
// database, and it sets the secrets config.js insists on. Real environment variables in .env are not used.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-test-secret-test-secret-123456";
process.env.DATABASE_URL = "";
process.env.PGHOST = "";
process.env.ADMIN_EMAIL = "admin@test.example";
process.env.ADMIN_PASSWORD = "AdminPass123";
process.env.DOCTOR_EMAIL = "doctor@test.example";
process.env.DOCTOR_PASSWORD = "DoctorPass123";
process.env.HOSPITAL_TZ = "Asia/Kolkata";
