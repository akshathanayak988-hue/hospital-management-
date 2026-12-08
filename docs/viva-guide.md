# Viva guide: how to demonstrate the project

About 10 minutes of demo, then questions. Practise the whole thing twice before the day.

## Before the viva (do this 15 minutes early)

1. Start the backend and the frontend (see the README). The backend log must say `API running on http://localhost:5000`. If you use PostgreSQL it must also say `Storage: PostgreSQL`.
2. Open **three separate browser sessions**: normal window, a private/incognito window, and a second browser (or another private window profile). The login is a cookie, and cookies are shared inside one browser, so one browser can only be one person at a time.
3. Sign in beforehand: admin in window 1, doctor in window 2. Keep the patient for the live demo (register a new patient on screen).
4. Have a terminal visible with the backend log, and `docs/database.md` open in case you are asked about the schema.
5. Run `npm test` in `backend/` once so you can say the result truthfully. Run `npm run test:api` and `npm run db:verify` too if you use PostgreSQL.

## The demo (follow this order)

| Time | What you do | What you say |
|---|---|---|
| 1 min | Show the project folders: `frontend`, `backend`, `docs`. Draw or point to the three layers. | "React frontend talks JSON over HTTP to an Express API, which uses PostgreSQL. The frontend never touches the database." |
| 1 min | **Register** a new patient. Try a bad email and a weak password first. | "Validation runs in the browser for quick feedback and again on the server, because the server can't trust the browser." You land on the patient dashboard. |
| 2 min | **Patient:** use the search box, then the specialty filter. Open a doctor, view the weekly availability. Choose a date, pick a time slot and book it. Open **My appointments**. | "The slots come from the doctor's availability, minus times already booked." |
| 1 min | **Duplicate booking:** in a second window register or sign in as another patient and try to book the same doctor, date and time. | "The slot is already gone, and if two people click at the same moment the database lets exactly one succeed." Show the message. |
| 1 min | **Cancel** the first patient's appointment, then book the freed slot from the second patient. | "Cancelling frees the slot." |
| 1 min | **Doctor** window: **Appointments** shows only this doctor's patients. Mark one **Complete** (a doctor can complete on or after the appointment date) or cancel one. Open **Availability**. | "A doctor only ever sees their own appointments. The server decides that from the login, not from anything the browser sends." |
| 2 min | **Admin** window: **Overview**, **Doctors** (add a doctor, deactivate one), **Patients** (the patient you just registered is in the list), **Appointments** (all of them, filter by status, cancel one). | "Only admins can create doctors, and patients cannot register themselves as doctors or admins." |
| 1 min | **Roles:** while signed in as the patient, type `/admin/dashboard` in the address bar. | "The page redirects, and even if someone skips the page the API answers 403." Optionally show `GET /api/admin/ping` returning 403 in the browser or Postman. |
| 1 min | **Logout**, then press the browser Back button. | "The session cookie is cleared, so the dashboard is no longer reachable." |

If time allows, show `backend/db/migrations/001_create_schema.sql` and point at the two `CREATE UNIQUE INDEX ... WHERE status = 'booked'` lines.

## How to explain the design

- **Layers.** Routes receive requests, services hold the rules (who may do what, what counts as a valid slot), stores talk to the database. Because of this, the same service code works with PostgreSQL or with the in-memory store used by the tests.
- **Authentication.** Passwords are hashed with bcrypt, never stored as text. After login the server sends a signed JWT in an httpOnly cookie, so JavaScript on the page can't steal it.
- **Authorisation.** Two middlewares: `authenticate` (is there a valid login for an active user?) then `authorize("admin")` and so on. The role is read from the database on every request.
- **Double booking.** Two layers: the service checks first so it can show a friendly message, and the database has the final say with partial unique indexes on booked rows. That is what makes simultaneous requests safe.
- **Dates and times.** Appointment dates and times are plain `YYYY-MM-DD` and `HH:MM` in the hospital's time zone, so a server or browser in another zone can't shift an appointment to a different day.

## Likely questions

**Why PostgreSQL?** Foreign keys, unique indexes and transactions fit the rules here, especially "one booked appointment per doctor per slot".

**Why a cookie and not localStorage for the token?** An httpOnly cookie can't be read by JavaScript, so a cross-site scripting bug can't steal it. `SameSite=Lax` limits cross-site requests.

**What is the difference between hashing and encryption?** Hashing is one-way: we can check a password but never recover it. Encryption can be reversed with a key.

**What happens when two patients book the same slot at the same time?** Both requests try to insert; PostgreSQL accepts one and rejects the other with a unique violation, which the API turns into `409 SLOT_TAKEN`.

**How do you stop a patient seeing someone else's appointments?** The patient id comes from the login, not from the request. Asking for another patient's appointment id returns 404, the same as an id that does not exist.

**What does CORS do here?** The browser page (port 5173) and the API (port 5000) are different origins. The API allows only `CLIENT_ORIGIN` and allows cookies (`credentials: true`).

**What would you add next?** Email or SMS reminders, password reset, patient profile editing, doctor profile photos, a rescheduling option, and automated browser tests.

## Be honest about the limits

- A signed token stays valid for up to 8 hours even after logout, because it is stateless (the cookie is cleared, but a copied token would still work until it expires). Instant revocation would need a token-version field or a session table.
- Password reset and email verification are not built.
- Changing a doctor's weekly hours does not move appointments that already exist outside the new hours.
- The frontend has no automated tests; it was checked by hand with the checklist in the README.
- In-memory mode loses its data when the server restarts; use PostgreSQL to show saved data.

## If something goes wrong during the demo

| Problem | Quick fix |
|---|---|
| Login says "Can't reach the server" | The backend is not running (start it with `npm run dev` in `backend/`), or `VITE_API_URL` is set to a wrong address (leave it empty in development). |
| Login works but you are logged out on refresh | Open the site as `http://localhost:5173`, not `127.0.0.1`. The cookie and CORS are set for `localhost`. |
| No time slots on a date | The doctor has that day off. Pick a weekday, or open the doctor's Availability. |
| Data vanished | You are in in-memory mode and the backend restarted. Register again, or switch to PostgreSQL. |
