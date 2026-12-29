-- =========================================================
-- FIX RLS POLICIES THAT READ public.staff AS THE CALLER
-- =========================================================
-- public.staff has RLS enabled with no policies, and `authenticated` / `anon`
-- have no privileges on it. Any policy whose USING clause queries
-- public.staff directly therefore fails every user-JWT SELECT with
-- "permission denied for table staff", for every role:
--
--   audit_logs               audit_logs_select_clinic_owner
--   branches                 "Users can view branches"
--   services                 "Users can view services"
--   doctors                  "Users can view doctors"
--   doctor_branches          "Users can view doctor branches"
--   doctor_branch_services   "Users can view doctor branch services"
--   doctor_working_hours     "Users can view doctor working hours"
--   doctor_unavailable_times "Users can view doctor unavailable times"
--   roles                    "Clinic users can read own clinic roles"
--
-- Rewrite each policy to resolve the caller through SECURITY DEFINER helpers
-- (get_current_staff_role / get_current_staff_clinic_id, plus a new
-- get_current_staff_clinic_role), so no policy reads public.staff as the
-- caller. Who can see what is unchanged:
--   * audit_logs: platform admins see all (existing
--     audit_logs_select_platform_admin, untouched); clinic owners see only
--     their own clinic's rows.
--   * clinic configuration tables: platform admins see all; clinic users
--     (owner / manager / staff) see only their own clinic's rows.
--   * roles: clinic users see only their own clinic's roles. The policy now
--     targets `authenticated` instead of PUBLIC, so anonymous reads return no
--     rows instead of failing.
--
-- (SELECT fn()) lets Postgres evaluate each helper once per statement
-- instead of once per row.
-- =========================================================


-- =========================================================
-- HELPER FUNCTION: GET CURRENT STAFF CLINIC ROLE
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_current_staff_clinic_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT s.clinic_role
    FROM public.staff s
    WHERE s.id = (SELECT auth.uid())
    LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_current_staff_clinic_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_current_staff_clinic_role() TO authenticated;


-- =========================================================
-- AUDIT LOGS
-- =========================================================

DROP POLICY IF EXISTS audit_logs_select_clinic_owner ON public.audit_logs;

CREATE POLICY audit_logs_select_clinic_owner
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (
    clinic_id IS NOT NULL
    AND (SELECT public.get_current_staff_role()) = 'clinic_user'
    AND (SELECT public.get_current_staff_clinic_role()) = 'owner'
    AND clinic_id = (SELECT public.get_current_staff_clinic_id())
  );


-- =========================================================
-- CLINIC CONFIGURATION (clinic_id column)
-- =========================================================

DROP POLICY IF EXISTS "Users can view branches" ON public.branches;

CREATE POLICY "Users can view branches"
  ON public.branches
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.get_current_staff_role()) = 'platform_admin'
    OR (
      (SELECT public.get_current_staff_role()) = 'clinic_user'
      AND (SELECT public.get_current_staff_clinic_role()) IN ('owner', 'manager', 'staff')
      AND clinic_id = (SELECT public.get_current_staff_clinic_id())
    )
  );

DROP POLICY IF EXISTS "Users can view services" ON public.services;

CREATE POLICY "Users can view services"
  ON public.services
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.get_current_staff_role()) = 'platform_admin'
    OR (
      (SELECT public.get_current_staff_role()) = 'clinic_user'
      AND (SELECT public.get_current_staff_clinic_role()) IN ('owner', 'manager', 'staff')
      AND clinic_id = (SELECT public.get_current_staff_clinic_id())
    )
  );

DROP POLICY IF EXISTS "Users can view doctors" ON public.doctors;

CREATE POLICY "Users can view doctors"
  ON public.doctors
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.get_current_staff_role()) = 'platform_admin'
    OR (
      (SELECT public.get_current_staff_role()) = 'clinic_user'
      AND (SELECT public.get_current_staff_clinic_role()) IN ('owner', 'manager', 'staff')
      AND clinic_id = (SELECT public.get_current_staff_clinic_id())
    )
  );

DROP POLICY IF EXISTS "Users can view doctor branches" ON public.doctor_branches;

CREATE POLICY "Users can view doctor branches"
  ON public.doctor_branches
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.get_current_staff_role()) = 'platform_admin'
    OR (
      (SELECT public.get_current_staff_role()) = 'clinic_user'
      AND (SELECT public.get_current_staff_clinic_role()) IN ('owner', 'manager', 'staff')
      AND clinic_id = (SELECT public.get_current_staff_clinic_id())
    )
  );

DROP POLICY IF EXISTS "Users can view doctor unavailable times" ON public.doctor_unavailable_times;

CREATE POLICY "Users can view doctor unavailable times"
  ON public.doctor_unavailable_times
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.get_current_staff_role()) = 'platform_admin'
    OR (
      (SELECT public.get_current_staff_role()) = 'clinic_user'
      AND (SELECT public.get_current_staff_clinic_role()) IN ('owner', 'manager', 'staff')
      AND clinic_id = (SELECT public.get_current_staff_clinic_id())
    )
  );


-- =========================================================
-- CLINIC CONFIGURATION (tenant via parent doctor_branches)
-- =========================================================

DROP POLICY IF EXISTS "Users can view doctor branch services" ON public.doctor_branch_services;

CREATE POLICY "Users can view doctor branch services"
  ON public.doctor_branch_services
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.doctor_branches db
       WHERE db.id = doctor_branch_services.doctor_branch_id
         AND (
           (SELECT public.get_current_staff_role()) = 'platform_admin'
           OR (
             (SELECT public.get_current_staff_role()) = 'clinic_user'
             AND (SELECT public.get_current_staff_clinic_role()) IN ('owner', 'manager', 'staff')
             AND db.clinic_id = (SELECT public.get_current_staff_clinic_id())
           )
         )
    )
  );

DROP POLICY IF EXISTS "Users can view doctor working hours" ON public.doctor_working_hours;

CREATE POLICY "Users can view doctor working hours"
  ON public.doctor_working_hours
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.doctor_branches db
       WHERE db.id = doctor_working_hours.doctor_branch_id
         AND (
           (SELECT public.get_current_staff_role()) = 'platform_admin'
           OR (
             (SELECT public.get_current_staff_role()) = 'clinic_user'
             AND (SELECT public.get_current_staff_clinic_role()) IN ('owner', 'manager', 'staff')
             AND db.clinic_id = (SELECT public.get_current_staff_clinic_id())
           )
         )
    )
  );


-- =========================================================
-- RBAC
-- =========================================================

DROP POLICY IF EXISTS "Clinic users can read own clinic roles" ON public.roles;

CREATE POLICY "Clinic users can read own clinic roles"
  ON public.roles
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.get_current_staff_role()) = 'clinic_user'
    AND clinic_id = (SELECT public.get_current_staff_clinic_id())
  );
