ALTER TABLE public.bookings
ADD COLUMN clinic_edit_reason TEXT;

ALTER TABLE public.bookings
ADD CONSTRAINT bookings_clinic_edit_reason_length
CHECK (
  clinic_edit_reason IS NULL OR char_length(clinic_edit_reason) <= 1000
);
