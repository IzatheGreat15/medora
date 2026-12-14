-- Protect booking service rows from direct client access.
ALTER TABLE public.booking_services ENABLE ROW LEVEL SECURITY;
