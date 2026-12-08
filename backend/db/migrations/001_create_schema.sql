-- MediSlot Hospital: initial schema (PostgreSQL 13 or newer).
-- Dates and times are the hospital's local wall-clock values (DATE and TIME, no time zone), exactly as the app uses them.
-- Run with:  npm run db:migrate

-- Keeps updated_at current on every UPDATE.
CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- users: everyone who can sign in (patients, doctors, admins)
-- ---------------------------------------------------------------------------------------------------------------
CREATE TABLE users (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text        NOT NULL,
  email         text        NOT NULL,
  phone         text        NOT NULL,
  password_hash text        NOT NULL,                       -- bcrypt hash, never the password
  role          text        NOT NULL,
  is_active     boolean     NOT NULL DEFAULT true,          -- false locks the account out
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_name_chk       CHECK (char_length(name) BETWEEN 2 AND 100),
  CONSTRAINT users_email_chk      CHECK (email = lower(email) AND char_length(email) <= 254),
  CONSTRAINT users_phone_chk      CHECK (phone ~ '^[0-9]{7,15}$'),
  CONSTRAINT users_role_chk       CHECK (role IN ('admin', 'doctor', 'patient')),
  CONSTRAINT users_email_uq       UNIQUE (email),           -- one account per email (the app stores it lower-cased)
  CONSTRAINT users_id_role_uq     UNIQUE (id, role)         -- lets other tables require "this user is a doctor / patient"
);
CREATE INDEX users_role_idx ON users (role);
CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------------------------------------------
-- doctors: professional profile, one per doctor user
-- ---------------------------------------------------------------------------------------------------------------
CREATE TABLE doctors (
  id                  uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid          NOT NULL,
  user_role           text          NOT NULL DEFAULT 'doctor',
  specialization      text          NOT NULL,
  registration_number text          NOT NULL,               -- medical council registration
  qualification       text,
  experience          smallint      NOT NULL DEFAULT 0,     -- years
  consultation_fee    numeric(10,2),
  created_at          timestamptz   NOT NULL DEFAULT now(),
  updated_at          timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT doctors_user_uq          UNIQUE (user_id),     -- a user has at most one doctor profile
  CONSTRAINT doctors_user_role_chk    CHECK (user_role = 'doctor'),
  -- the linked user must have role 'doctor'; deleting the user deletes the profile
  CONSTRAINT doctors_user_fk          FOREIGN KEY (user_id, user_role) REFERENCES users (id, role) ON DELETE CASCADE,
  CONSTRAINT doctors_specialization_chk CHECK (char_length(specialization) BETWEEN 2 AND 60),
  CONSTRAINT doctors_registration_chk CHECK (char_length(registration_number) BETWEEN 3 AND 30),
  CONSTRAINT doctors_qualification_chk CHECK (qualification IS NULL OR char_length(qualification) <= 120),
  CONSTRAINT doctors_experience_chk   CHECK (experience BETWEEN 0 AND 60),
  CONSTRAINT doctors_fee_chk          CHECK (consultation_fee IS NULL OR consultation_fee >= 0)
);
CREATE UNIQUE INDEX doctors_registration_number_uq ON doctors (lower(registration_number));
CREATE INDEX doctors_specialization_idx ON doctors (specialization);
CREATE TRIGGER doctors_set_updated_at BEFORE UPDATE ON doctors FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------------------------------------------
-- doctor_availability: one row per doctor per weekday (7 rows each)
-- ---------------------------------------------------------------------------------------------------------------
CREATE TABLE doctor_availability (
  id           uuid     PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id    uuid     NOT NULL REFERENCES doctors (id) ON DELETE CASCADE,
  day_of_week  smallint NOT NULL,                           -- ISO: 1 = Monday ... 7 = Sunday
  is_available boolean  NOT NULL DEFAULT true,              -- false = day off (the hours are kept for when it's switched back on)
  start_time   time     NOT NULL,
  end_time     time     NOT NULL,
  CONSTRAINT doctor_availability_day_chk   CHECK (day_of_week BETWEEN 1 AND 7),
  CONSTRAINT doctor_availability_hours_chk CHECK (NOT is_available OR end_time > start_time),
  CONSTRAINT doctor_availability_day_uq    UNIQUE (doctor_id, day_of_week)   -- also the index for "this doctor's week"
);

-- ---------------------------------------------------------------------------------------------------------------
-- appointments
-- ---------------------------------------------------------------------------------------------------------------
CREATE TABLE appointments (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id       uuid        NOT NULL,
  patient_role     text        NOT NULL DEFAULT 'patient',
  doctor_id        uuid,                                    -- becomes NULL only if the doctor is removed; history is kept
  appointment_date date        NOT NULL,
  start_time       time        NOT NULL,
  end_time         time        NOT NULL,
  status           text        NOT NULL DEFAULT 'booked',
  visit_type       text        NOT NULL DEFAULT 'Consultation',
  reason           text        NOT NULL DEFAULT '',
  cancelled_by     text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT appointments_patient_role_chk CHECK (patient_role = 'patient'),
  -- the patient must be a user with role 'patient'; a patient with appointments can't be deleted
  CONSTRAINT appointments_patient_fk       FOREIGN KEY (patient_id, patient_role) REFERENCES users (id, role) ON DELETE RESTRICT,
  CONSTRAINT appointments_doctor_fk        FOREIGN KEY (doctor_id) REFERENCES doctors (id) ON DELETE SET NULL,
  CONSTRAINT appointments_time_order_chk   CHECK (end_time > start_time),
  CONSTRAINT appointments_status_chk       CHECK (status IN ('booked', 'cancelled', 'completed')),
  CONSTRAINT appointments_visit_type_chk   CHECK (visit_type IN ('Consultation', 'Follow-up', 'Check-up', 'Results')),
  CONSTRAINT appointments_reason_chk       CHECK (char_length(reason) <= 200),
  CONSTRAINT appointments_cancelled_by_chk CHECK (cancelled_by IS NULL OR (status = 'cancelled' AND cancelled_by IN ('patient', 'doctor', 'admin'))),
  CONSTRAINT appointments_booked_doctor_chk CHECK (status <> 'booked' OR doctor_id IS NOT NULL)
);

-- NO DOUBLE BOOKING. While an appointment is 'booked' it owns its slot; cancelled and completed ones don't.
-- Two simultaneous bookings of the same slot can't both succeed: the second INSERT fails with a unique violation.
CREATE UNIQUE INDEX appointments_doctor_slot_uq  ON appointments (doctor_id,  appointment_date, start_time) WHERE status = 'booked';
-- A patient can't be booked in two places at the same time.
CREATE UNIQUE INDEX appointments_patient_slot_uq ON appointments (patient_id, appointment_date, start_time) WHERE status = 'booked';

-- Lookups: a patient's list, a doctor's list/schedule, and the admin list by date.
CREATE INDEX appointments_patient_idx ON appointments (patient_id, appointment_date, start_time);
CREATE INDEX appointments_doctor_idx  ON appointments (doctor_id,  appointment_date, start_time);
CREATE INDEX appointments_date_idx    ON appointments (appointment_date, start_time);
CREATE TRIGGER appointments_set_updated_at BEFORE UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION set_updated_at();
