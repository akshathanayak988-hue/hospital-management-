# API reference

Base URL `http://localhost:5000/api`. All bodies are JSON. Sessions use a signed token in an **httpOnly cookie** (`cw_token`), so the browser sends it automatically and JavaScript cannot read it. Every error has the same shape:

```json
{ "error": { "code": "SLOT_TAKEN", "message": "That time was just booked. Please choose another.", "fields": { "time": "..." } } }
```

## Endpoints

| Method and path | Who | What it does |
|---|---|---|
| `GET /health` | anyone | `{ ok: true }` |
| `POST /auth/register` | anyone | Creates a **patient** and signs them in. Body: `fullName`, `email`, `phone` (10 digits), `password` (8 to 72 chars, a letter and a number). Any other field, including `role`, is rejected. `201` |
| `POST /auth/login` | anyone | `{ email, password }`. `200` + `{ user }`. Wrong email or password gives the same `401` message. |
| `POST /auth/logout` | anyone | Clears the cookie. `204` |
| `GET /auth/me` | signed in | The current user, or `401` |
| `GET /doctors/specializations` | signed in | The specialty list used by filters and forms |
| `GET /doctors?search=&specialty=&status=` | signed in | Patients and doctors see **active** doctors only, without email or registration number. `status` (`all`, `active`, `inactive`) works for admins only. |
| `GET /doctors/:id` | signed in | One doctor with weekly availability |
| `POST /doctors` | admin | Creates the doctor's login and profile. Body: `fullName`, `email`, `phone`, `password`, `specialty`, `regNo`, `experience`, optional `status`, `qualification`, `consultationFee` |
| `PATCH /doctors/:id` | admin | Send only the fields to change |
| `PATCH /doctors/:id/status` | admin | `{ status: "active" \| "inactive" }`. Inactive doctors cannot sign in. |
| `DELETE /doctors/:id` | admin | Permanent. Upcoming booked appointments are cancelled; past ones stay as records. |
| `GET /doctors/:id/availability` | signed in | The 7-day week |
| `PUT /doctors/:id/availability` | admin, or the doctor for their own id | `{ availability: [7 rows of { dayName, on, start, end }] }` |
| `GET /appointments/slots?doctorId=&date=YYYY-MM-DD` | signed in | Every slot that day with `available: true/false`. Never says who booked a slot. |
| `POST /appointments` | patient | `{ doctorId, date, time, type?, reason? }`. The patient is always the signed-in user. `201`, or `409 SLOT_TAKEN`. |
| `GET /appointments/patient` | patient | Only the signed-in patient's appointments |
| `GET /appointments/doctor` | doctor | Only the signed-in doctor's appointments |
| `GET /appointments` | admin | Everything. Optional `doctorId`, `status`, `from`, `to`. |
| `POST /appointments/:id/cancel` | patient (own), doctor (own), admin | `booked` to `cancelled` |
| `PATCH /appointments/:id/status` | doctor (own), admin | `{ status: "completed" \| "cancelled" }` |
| `GET /patients?search=` | admin | Registered patients: `id, name, email, phone, active, registered` |
| `GET /patient/ping`, `/doctor/ping`, `/admin/ping` | the matching role | Tiny role-protected routes, handy for showing `403` in a demo |

The list endpoints for appointments also accept `status` (`booked`, `cancelled`, `completed`), `from` and `to`.

## Error codes

| Status | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Input rejected; `fields` says which. Unknown fields are reported under `_form`. |
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` | Not signed in, session expired, or wrong email or password |
| 403 | `FORBIDDEN` | Signed in, but the role is not allowed |
| 404 | `NOT_FOUND` | Missing, inactive doctor, or someone else's appointment (the same answer, so ids can't be probed) |
| 409 | `EMAIL_EXISTS`, `REG_NO_EXISTS`, `SLOT_TAKEN`, `PATIENT_BUSY`, `INVALID_STATE`, `TOO_LATE`, `TOO_EARLY` | A rule was broken; see below |
| 429 | `RATE_LIMITED` | More than 20 login or register attempts in 15 minutes |

## Booking rules (all enforced on the server)

- **No double booking.** `appointmentStore.create` checks and inserts in one step. With PostgreSQL, two partial unique indexes (see [database.md](database.md)) make the database itself refuse a second `booked` row for the same doctor and time, or for the same patient and time. The loser of a race gets `409 SLOT_TAKEN` (or `PATIENT_BUSY`). Cancelling or completing frees the slot.
- **Availability.** The date is today up to 60 days ahead, the doctor must work that weekday, the time must be one of the 30-minute slots inside their hours, and it must start at least 30 minutes from now. All in `HOSPITAL_TZ` (default `Asia/Kolkata`), not the server's or browser's zone.
- **Ownership.** Patients and doctors only reach their own appointments. The id always comes from the session, never from the request.
- **Statuses.** `booked` goes to `completed` or `cancelled`, with no way back. A doctor or admin can complete an appointment on or after its date (`TOO_EARLY` before). A patient can cancel only before it starts (`TOO_LATE` after). If two people change one appointment at once, only one succeeds (`INVALID_STATE`).

## Security summary

Passwords are hashed with bcrypt (cost 12) and the hash is never returned. Every input is validated with zod and unknown fields are rejected. The user's role is read from the database on every request, so deactivating an account takes effect at once. Also: rate limiting on login and register, helmet headers, CORS limited to `CLIENT_ORIGIN`, a 10 KB body limit, and a `SameSite=Lax` cookie (`Secure` in production).

## Trying it with curl

On Windows use `curl.exe` in PowerShell, or Postman. `-c` and `-b` keep the cookie between calls.

```bash
API=http://localhost:5000/api; J='Content-Type: application/json'
curl -i -c p.txt -H "$J" -d '{"fullName":"Asha Rao","email":"asha@example.com","phone":"9876543210","password":"Secret123"}' $API/auth/register   # 201
curl -i -H "$J" -d '{"fullName":"Evil","email":"evil@example.com","phone":"9876543210","password":"Secret123","role":"admin"}' $API/auth/register  # 400
curl -i $API/auth/me                      # 401 (no cookie)
curl -i -b p.txt $API/patient/ping        # 200
curl -i -b p.txt $API/admin/ping          # 403
curl -i -b p.txt $API/doctors             # the doctor list; copy an "id"
```
