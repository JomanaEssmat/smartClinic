-- Double-booking protection enforced by the database itself.
--
-- Checking for a free slot in application code is not enough: two receptionists
-- can check the same slot at the same moment and both see it free. These
-- exclusion constraints make PostgreSQL reject the second insert, whatever the
-- application does. Only active appointments count; completed, no-show and
-- cancelled ones keep their time slot for history but no longer block it.
--
-- tsrange(start, end) is half-open [start, end), so back-to-back appointments
-- (10:00-10:20 and 10:20-10:40) do not overlap.
--
-- btree_gist lets a GiST index combine plain equality (doctor_id =) with range
-- overlap (&&).

CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_no_doctor_overlap"
  EXCLUDE USING gist ("doctor_id" WITH =, tsrange("start_at", "end_at") WITH &&)
  WHERE ("status" IN ('booked', 'confirmed', 'arrived', 'in_consultation'));
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_no_patient_overlap"
  EXCLUDE USING gist ("patient_id" WITH =, tsrange("start_at", "end_at") WITH &&)
  WHERE ("status" IN ('booked', 'confirmed', 'arrived', 'in_consultation'));
