ALTER TABLE public.bookings
ADD COLUMN clinic_reject_reason TEXT;

ALTER TABLE public.bookings
ADD CONSTRAINT bookings_clinic_reject_reason_length
CHECK (
  clinic_reject_reason IS NULL OR char_length(clinic_reject_reason) <= 1000
);
