# MediSlot: Hospital Appointment Management System

A web application where patients find doctors and book appointments, doctors manage their own schedule, and administrators manage doctors, patients and every appointment. College project.

## Features

**Everyone**
- Registration (patients only) and sign-in with email and password, with validation and clear error messages
- Role-based access: patient, doctor and admin each get their own dashboard and can reach only their own data
- Sign out

**Patient**
- Search doctors by name and filter by specialty
- View a doctor's details and weekly available hours
- Book an appointment in a free time slot (taken and past slots are not offered)
- See upcoming and past appointments, and cancel an upcoming one

**Doctor**
- Overview of today's appointments, and a list of their own appointments filtered by status
- Mark an appointment as completed, or cancel it
- Set their weekly availability

**Admin**
- Overview of doctors, patients and today's appointments
- Add, edit, activate/deactivate and delete doctors; set their availability
- See and filter all appointments, cancel or complete them
- List and search registered patients

**Rules the server enforces**
- A time slot can't be booked twice (two patients can't take the same doctor and time, and one patient can't be in two places at once)
- Bookings only on the doctor's working days and hours, from today up to 60 days ahead, at least 30 minutes before the start
- Cancelled appointments free their slot; completed and cancelled appointments can't be changed again

Which of these have been tested, and how, is listed under [Testing](#testing).

## Technologies used

| Part | Technology |
|---|---|
| Frontend | React 18, React Router 6, Vite 5 |
| Backend | Node.js 18+, Express 4 |
| Database | PostgreSQL 13+ (an in-memory store is available for quick local runs and tests) |
| Authentication | bcrypt password hashing (bcryptjs), JWT in an httpOnly cookie |
| Validation and security | zod, helmet, cors, express-rate-limit |
| Testing | Node's built-in test runner (`node --test`) |
| Local database | Docker Compose (optional) |

## Project folder structure

```
├── backend/
│   ├── db/
│   │   └── migrations/
│   │       └── 001_create_schema.sql  # Tables, keys, checks and the no-double-booking indexes
│   ├── scripts/
│   │   └── setup-env.js               # npm run setup: writes the .env files
│   ├── src/
│   │   ├── db/                        # Database tools: migrate, seed, verify, connection pool  [migrate.js, pool.js, seed.js, settings.js, verify.js]
│   │   ├── middleware/
│   │   │   └── auth.js                # Login check (cookie + JWT) and role check
│   │   ├── routes/                    # URLs and who may call them  [appointments.js, auth.js, doctors.js, patients.js, protected.js]
│   │   ├── services/                  # The business rules (booking, doctors, patients)  [appointments.js, doctors.js, patients.js]
│   │   ├── store/                     # Picks PostgreSQL or memory for each kind of data
│   │   │   ├── memory/                # In-memory versions (quick local work and tests)  [appointments.js, doctors.js, users.js]
│   │   │   ├── pg/                    # PostgreSQL versions  [appointments.js, doctors.js, users.js]
│   │   │   ├── appointments.js
│   │   │   ├── doctors.js
│   │   │   └── users.js
│   │   ├── utils/                     # Time zone and date helpers, errors, password hashing  [http.js, password.js, time.js]
│   │   ├── app.js                     # Express app: security middleware and routes
│   │   ├── config.js                  # Settings read from environment variables
│   │   ├── seed.js                    # Creates the admin (and demo doctors in memory mode)
│   │   ├── server.js                  # Starts the API: checks the database, seeds, listens
│   │   └── validators.js              # zod rules for every request
│   ├── tests/                         # Automated tests (npm test, npm run test:api)  [api.test.js, appointments.test.js, doctors-patients.test.js, validators-time.test.js]
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── api.md                         # Every endpoint, error codes, booking rules
│   ├── database.md                    # Tables, ER diagram, database setup
│   └── viva-guide.md                  # How to demonstrate the project
├── frontend/
│   ├── src/
│   │   ├── api/                       # All calls to the backend (one file per area)  [appointments.js, client.js, doctors.js, patients.js]
│   │   ├── auth/                      # Login state, route guard, login page layout  [AuthContext.jsx, AuthLayout.jsx]
│   │   ├── components/
│   │   │   └── ui.jsx                 # Shared UI pieces and styles
│   │   ├── pages/                     # Login, Register and the three dashboards
│   │   │   ├── AdminDashboard.jsx
│   │   │   ├── DoctorDashboard.jsx
│   │   │   ├── LoginPage.jsx
│   │   │   ├── PatientDashboard.jsx
│   │   │   └── RegisterPage.jsx
│   │   ├── App.jsx                    # Routes and role-protected pages
│   │   ├── index.css
│   │   └── main.jsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── .env.example
├── .gitignore
├── docker-compose.yml                 # Local PostgreSQL in Docker
└── README.md

```

## Installation

You need **Node.js 18 or newer** (nodejs.org, LTS version) and npm. For the full database setup you also need **Docker Desktop** or an installed **PostgreSQL 13+**. The quick demo needs neither.

```bash
cd backend  && npm install
cd ../frontend && npm install
```

## Database setup

Pick one. Details, the table design and troubleshooting are in [docs/database.md](docs/database.md).

**A. Quick demo, no database.** Nothing to set up. The API keeps data in memory and says so in its log; everything is lost when the backend stops. Good for trying the app, not for a demonstration of saved data.

**B. PostgreSQL in Docker (recommended).** From the `backend` folder:
```bash
npm run setup -- docker      # writes backend/.env, frontend/.env and a root .env with a random database password
cd ..
docker compose up -d         # starts PostgreSQL
cd backend
npm run db:migrate           # creates the tables, keys and the no-double-booking indexes
npm run db:verify            # optional: checks the database rules on your PostgreSQL; saves nothing
npm run db:seed              # sample doctors, patients and appointments
```

**C. A PostgreSQL you already have.** Create a role and database (see docs/database.md), then:
```bash
npm run setup -- postgres://medislot:YOUR_PASSWORD@localhost:5432/medislot
npm run db:migrate
npm run db:seed
```

`npm run setup` never overwrites an existing `.env`. To write the files by hand instead, copy each `.env.example` to `.env` and fill it in (`JWT_SECRET` must be 32 or more characters).

## Run the project

Two terminals.

```bash
# Terminal 1: backend  ->  http://localhost:5000
cd backend
npm run setup        # first time only (skip if you already did it in step B or C)
npm run dev

# Terminal 2: frontend  ->  http://localhost:5173
cd frontend
npm run dev
```

Open **http://localhost:5173** (`127.0.0.1` also works: the dev server proxies `/api` to the backend). With a database, the backend log says `Storage: PostgreSQL`; without one it warns `Storage: IN MEMORY`.

## Sample login credentials

These are **demo values created by `npm run setup`, for local use only**. Change them in `backend/.env` before using the project anywhere real.

| Mode | Role | Email | Password |
|---|---|---|---|
| A (in memory) | Admin | `admin@medislot.example` | `Admin@12345` |
| A (in memory) | Doctor | `doctor@medislot.example` | `Doctor@12345` |
| A (in memory) | Patient | register on the Register page | your choice |
| B or C, after `db:seed` | Admin | `admin@medislot.example` | `Cedar@12345` * |
| B or C, after `db:seed` | Doctors | `meera.rao@`, `anil.kapoor@`, `priya.menon@`, `nisha.verma@`, `rahul.shetty@` + `medislot.example` | `Cedar@12345` |
| B or C, after `db:seed` | Patients | `asha.pai@`, `ravi.kumar@`, `divya.nair@`, `karthik.hegde@` + `patients.example` | `Cedar@12345` |

\* Sample accounts use `SEED_PASSWORD`. The admin gets `SEED_PASSWORD` if `db:seed` runs before the backend has ever started, otherwise `ADMIN_PASSWORD` from `backend/.env` (`Admin@12345` with the defaults). The sample doctor Suresh Bhat is inactive on purpose and cannot sign in. In mode A the sample doctors in the list have no login.

## Testing

Run from `backend/`:

| Command | What it does |
|---|---|
| `npm test` | 30 automated tests of the booking, doctor, patient and validation logic, against the in-memory store (never touches your database) |
| `npm run test:api` | End-to-end test over real HTTP: register, login, logout, roles (401/403), doctor list, booking, duplicate booking, cancellation, doctor management, patients list |
| `npm run db:verify` | Proves the PostgreSQL rules (unique slots, keys, checks) on your database; changes nothing |

**What had been verified when this version was prepared**
- `npm test`: all 30 tests passed. They cover: slot generation, booking, refusing a second booking of a slot (including two patients booking at the same moment), a patient double-booked at the same time, cancelling and freeing a slot, who may cancel or complete what, lists limited to their own role, removing a doctor, doctor creation and duplicate checks, hiding inactive doctors and private fields, the patients list, and the request validation rules (including that `role` can't be sent when registering). Deliberately removing the duplicate-booking check made the duplicate-booking tests fail, so they do detect that bug.
- The imports between all backend and frontend files resolve, every file passes a syntax check, and every URL the frontend calls exists in the backend.

**Not yet verified: run these yourself and note the result**

| Check | How | Result / date |
|---|---|---|
| Login, registration and roles over HTTP | `npm run test:api` | |
| Database rules on PostgreSQL | `npm run db:verify` | |
| Backend starts with PostgreSQL | log shows `Storage: PostgreSQL` | |
| Frontend builds | `npm run build` in `frontend/` | |
| Screens, forms and dashboards | the browser checklist below | |

**Browser checklist** (frontend has no automated tests)
1. Register a patient: a weak password, a bad phone number and an existing email each show an error; a valid form signs you in.
2. Sign out and sign in again. Wrong password shows "Incorrect email or password."
3. Patient: search a doctor by name, filter by specialty, open a doctor, book a free slot.
4. Book the same slot as a second patient: it is refused. Cancel the first booking, then the second patient can book it.
5. As a patient open `/admin/dashboard`: you are redirected.
6. Doctor: sees only their own appointments; completing and cancelling work; saving availability works.
7. Admin: add a doctor, then sign in as that doctor; deactivate the doctor and the login stops working; the Patients tab lists the patients you registered; Appointments can be filtered and cancelled.
8. Resize the browser to phone width: dashboards stay usable.

## Documentation

- [docs/api.md](docs/api.md): every endpoint, error codes, booking rules, curl examples
- [docs/database.md](docs/database.md): tables, diagram, setup, troubleshooting
- [docs/viva-guide.md](docs/viva-guide.md): how to demonstrate the project and answer questions

## Known limitations

- Password reset, email verification and email or SMS reminders are not built.
- A signed login token stays valid for up to 8 hours even after logout (the cookie is cleared, but a copied token would still work until it expires).
- Shortening a doctor's weekly hours does not move bookings that already exist outside the new hours.
- A patient can't edit their profile after registering.
- With no `DATABASE_URL` the data is in memory and is lost on restart; production requires a database.
- Dates for "today" on the admin overview use the browser's date; the server uses the hospital time zone (`HOSPITAL_TZ`, default `Asia/Kolkata`).

## Team

| Name | Roll number | Role in the project |
|---|---|---|
| [Add name] | [Add roll number] | |
| [Add name] | [Add roll number] | |
| [Add name] | [Add roll number] | |
| [Add name] | [Add roll number] | |

College: [Add college name]  |  Course and year: [Add]  |  Guide: [Add]

## Google sign-in (optional)

1. In Google Cloud Console > APIs & Services > Credentials, create an **OAuth client ID** of type **Web application**.
2. Under **Authorized JavaScript origins** add `http://localhost:5173` (and `http://127.0.0.1:5173` if you use it, plus your live site address when deployed).
3. Put the client ID in `backend/.env` as `GOOGLE_CLIENT_ID=...apps.googleusercontent.com` and restart the backend. The "Continue with Google" button then appears on the login and register pages.

A Google email that already has a MediSlot account signs into it; a new one creates a patient account (phone is set to the placeholder `0000000000`). Leave `GOOGLE_CLIENT_ID` empty to hide the button.
