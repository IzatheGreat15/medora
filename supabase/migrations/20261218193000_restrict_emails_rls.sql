-- Email history must be read server-side with an explicit permission check.
DROP POLICY IF EXISTS "Clinic staff can view their clinic emails"
ON public.emails;
