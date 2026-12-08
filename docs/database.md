# Database design and setup

The app stores users, doctors, appointments and weekly hours in **PostgreSQL 13 or newer**. PostgreSQL was chosen because it fits the rules the app already relies on (unique slots, foreign keys, transactions).

## Tables

```mermaid
erDiagram
  users ||--o| doctors : "has profile (doctor users only)"
  users ||--o{ appointments : "books (patient users only)"
  doctors ||--|{ doctor_availability : "works these days"
  doctors |o--o{ appointments : "sees"
  users { uuid id PK
          text name
          text email UK
          text phone
          text password_hash
          text role
          bool is_active }
  doctors { uuid id PK
            uuid user_id FK,UK
            text specialization
            text registration_number UK
            text qualification
            smallint experience
            numeric consultation_fee }
  doctor_availability { uuid id PK
                        uuid doctor_id FK
                        smallint day_of_week
                        bool is_available
                        time start_time
                        time end_time }
  appointments { uuid id PK
                 uuid patient_id FK
                 uuid doctor_id FK
                 date appointment_date
                 time start_time
                 time end_time
                 text status
                 text visit_type
                 text reason
                 text cancelled_by }
```

The full definition, with every key, check and index, is in [`backend/db/migrations/001_create_schema.sql`](../backend/db/migrations/001_create_schema.sql). Timestamps `created_at` and `updated_at` are on `users`, `doctors` and `appointments` (kept current by a trigger).

| Table | Purpose | Keys and rules |
|---|---|---|
| `users` | Everyone who can sign in | PK `id`. `email` unique and lower-case. `role` is `admin`, `doctor` or `patient`. `password_hash` is a bcrypt hash. `is_active = false` locks an account out. |
| `doctors` | A doctor's profile | PK `id`. `user_id` is unique and a foreign key to `users`, and that user must have role `doctor`. `registration_number` is unique ignoring capital letters. `experience` 0 to 60, `consultation_fee` not negative. Deleting the user deletes the profile. |
| `doctor_availability` | Weekly hours, 7 rows per doctor | PK `id`. FK `doctor_id`. `day_of_week` 1 (Monday) to 7 (Sunday). One row per doctor per day. A working day must end after it starts. `is_available = false` is a day off; its hours are kept. |
| `appointments` | Bookings | PK `id`. FK `patient_id` (must be a patient; a patient who has appointments can't be deleted). FK `doctor_id` (set to NULL if the doctor is removed, so history survives). `status` is `booked`, `cancelled` or `completed`. End time must be after start time. A `booked` appointment must have a doctor. |

Dates and times are the hospital's local wall-clock values (`DATE` and `TIME`, no time zone), the same values the app and API use. `HOSPITAL_TZ` decides what "today" means.

## Preventing duplicate slots

Two partial unique indexes on `appointments`, covering only rows with `status = 'booked'`:

- `appointments_doctor_slot_uq` on (`doctor_id`, `appointment_date`, `start_time`): a doctor can't have two booked appointments in the same slot.
- `appointments_patient_slot_uq` on (`patient_id`, `appointment_date`, `start_time`): a patient can't be booked in two places at once.

The app just inserts. If two people book the same slot at the same moment, PostgreSQL accepts one and rejects the other with a unique violation, which the API returns as `409 SLOT_TAKEN`. Cancelling or completing an appointment frees the slot. Other indexes speed up the patient list, the doctor list and the admin list by date.

## Create and initialise the database

You need Node.js 18+ and PostgreSQL 13+. Pick **A** or **B**.

**A. PostgreSQL in Docker (easiest)**
```bash
cp .env.example .env              # in the project root; set POSTGRES_PASSWORD
docker compose up -d              # starts PostgreSQL on 127.0.0.1:5432
```

**B. PostgreSQL you already have**
```bash
# as a PostgreSQL superuser (replace the placeholders)
psql -U postgres -c "CREATE ROLE medislot LOGIN PASSWORD 'CHOOSE_A_PASSWORD';"
psql -U postgres -c "CREATE DATABASE medislot OWNER medislot;"
```

**Then, for both**
```bash
cd backend
npm install
cp .env.example .env
```
Edit `backend/.env`:
- `DATABASE_URL=postgres://medislot:YOUR_PASSWORD@localhost:5432/medislot` (the same password you chose; URL-encode special characters, for example `@` becomes `%40`)
- `SEED_PASSWORD=` any password for the sample accounts (8 or more characters, a letter and a number)
- plus `JWT_SECRET` and `ADMIN_PASSWORD` as before

```bash
npm run db:migrate    # creates the tables, indexes and constraints
npm run db:verify     # optional: proves the rules work on your PostgreSQL (saves nothing)
npm run db:seed       # optional: loads sample data
npm run dev           # the log should say "Storage: PostgreSQL"
```

### Sample data (`npm run db:seed`)
1 admin, 6 doctors (one inactive) with weekly hours, 4 patients and 9 appointments (completed, cancelled and upcoming) placed around today's date. All sample accounts use the `SEED_PASSWORD` you set; the command prints the email addresses. It is safe to run again, and it refuses to run when `NODE_ENV=production`.

### Other commands
| Command | What it does |
|---|---|
| `npm run db:status` | Lists applied and pending migrations |
| `npm run db:reset -- --yes` | Development only: drops all tables and migrates again |

To change the schema later, add `002_something.sql` next to the first file and run `npm run db:migrate`. Never edit a migration that has already been applied (the runner will refuse to continue if you do).

## Configuration and secrets

All database settings come from environment variables; no password or connection string is in the source code. `backend/.env` and the root `.env` are git-ignored. On a host, set the same variables in its secret settings.

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | `postgres://USER:PASSWORD@HOST:5432/DBNAME`. Or use `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` instead. |
| `DB_SSL` | `false` (default), `true` (encrypted, certificate checked) or `no-verify`. Most managed databases need `true` or `no-verify`. |
| `DB_POOL_MAX` | Maximum connections (default 10). |
| `SEED_PASSWORD` | Password for the sample accounts. Only used by `db:seed`. |

With no `DATABASE_URL` the API still runs with in-memory data, and says so in the log. That is for quick local work only: in production (`NODE_ENV=production`) a database is required and the server won't start without one.

## How the app uses it

The three stores in `backend/src/store/` (`users.js`, `doctors.js`, `appointments.js`) choose PostgreSQL or memory, and the rest of the app is unchanged. The PostgreSQL versions are in `store/pg/`. The API still identifies a doctor by their **user id**, so the frontend didn't need changes; inside the database, appointments point at `doctors.id`. Creating a doctor (profile plus seven days of hours) and saving hours each happen in one transaction.

New optional doctor fields: `qualification` and `consultationFee` can be sent when creating or updating a doctor and appear in the doctor API responses. The admin form doesn't have inputs for them yet.

## Troubleshooting

- **`Cannot start: ... not set up yet`**: run `npm run db:migrate`.
- **`password authentication failed`**: the password in `DATABASE_URL` doesn't match the one the role was created with (or isn't URL-encoded).
- **`ECONNREFUSED`**: PostgreSQL isn't running, or host/port is wrong. With Docker, check `docker compose ps`.
- **`SSL/TLS required` or `no pg_hba.conf entry ... no encryption`**: set `DB_SSL=true` (or `no-verify`).
- **`was edited after it was applied`**: restore the migration file and put your change in a new one.
