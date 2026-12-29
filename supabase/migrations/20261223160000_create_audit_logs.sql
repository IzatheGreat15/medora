-- =========================================================
-- AUDIT LOGS ([M-08])
-- =========================================================
-- Append-only record of who changed what, for every staff role
-- (platform_admin and clinic_user), plus public visitors and system jobs.
--
-- Actor resolution (in order):
--   1. Service-role requests (the Next.js server): the
--      `x-medora-actor-id` request header set by createSupabaseAdmin().
--      `x-medora-actor-kind: public` marks unauthenticated visitors.
--      Headers are trusted ONLY when the JWT role is service_role, which
--      only the server can present.
--   2. Authenticated user-JWT requests: auth.uid().
--   3. Anything else (cron, migrations, SQL console): 'system'.
-- =========================================================

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- No FKs: log rows must outlive deleted clinics and staff.
  clinic_id uuid NULL,
  actor_staff_id uuid NULL,
  actor_role text NOT NULL
    CHECK (actor_role IN ('platform_admin', 'clinic_user', 'public', 'system')),
  actor_clinic_role text NULL,
  action text NOT NULL
    CHECK (action IN ('insert', 'update', 'delete', 'context_switch')),
  table_name text NOT NULL,
  record_id text NULL,
  changes jsonb NULL,
  via_admin_override boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_clinic_created_idx
  ON public.audit_logs (clinic_id, created_at DESC);
CREATE INDEX audit_logs_actor_created_idx
  ON public.audit_logs (actor_staff_id, created_at DESC);
CREATE INDEX audit_logs_record_idx
  ON public.audit_logs (table_name, record_id);

COMMENT ON TABLE public.audit_logs IS
  'Append-only audit trail of data changes by platform admins, clinic users, public visitors and system jobs.';


-- =========================================================
-- APPEND-ONLY GUARD
-- =========================================================

CREATE OR REPLACE FUNCTION public.audit_logs_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$;

CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.audit_logs_block_mutation();


-- =========================================================
-- ACTOR RESOLUTION
-- =========================================================

CREATE OR REPLACE FUNCTION public.audit_resolve_actor(
  OUT actor_staff_id uuid,
  OUT actor_role text,
  OUT actor_clinic_role text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_claims jsonb;
  v_headers jsonb;
  v_header_actor text;
  v_actor_kind text;
  v_staff record;
BEGIN
  BEGIN
    v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  EXCEPTION WHEN others THEN
    v_claims := NULL;
    v_headers := NULL;
  END;

  IF v_claims ->> 'role' = 'service_role' THEN
    v_header_actor := v_headers ->> 'x-medora-actor-id';
    v_actor_kind := v_headers ->> 'x-medora-actor-kind';

    IF v_header_actor ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      actor_staff_id := v_header_actor::uuid;
    END IF;
  ELSIF v_claims ->> 'sub' IS NOT NULL
    AND v_claims ->> 'role' = 'authenticated' THEN
    actor_staff_id := (v_claims ->> 'sub')::uuid;
  END IF;

  IF actor_staff_id IS NOT NULL THEN
    SELECT s.role, s.clinic_role
      INTO v_staff
      FROM public.staff s
     WHERE s.id = actor_staff_id;

    IF FOUND THEN
      actor_role := v_staff.role;
      actor_clinic_role := v_staff.clinic_role;
      RETURN;
    END IF;
  END IF;

  -- Unknown or no staff identity.
  IF v_actor_kind = 'public' OR v_claims ->> 'role' = 'anon' THEN
    actor_role := 'public';
  ELSE
    actor_role := 'system';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_resolve_actor() FROM PUBLIC;


-- =========================================================
-- ROW-CHANGE TRIGGER
-- =========================================================
-- TG_ARGV[0] clinic source:
--   'column'                 row.clinic_id (default)
--   'self'                   row.id (the clinics table)
--   'none'                   platform-level table (no clinic)
--   'parent:<table>:<fk>'    clinic_id of public.<table> where id = row.<fk>
-- TG_ARGV[1] detail:
--   'full'    store old/new values of changed columns (default)
--   'redact'  store changed column NAMES only (patient SPI tables, RA 10173)

CREATE OR REPLACE FUNCTION public.audit_row_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_source text := coalesce(TG_ARGV[0], 'column');
  v_detail text := coalesce(TG_ARGV[1], 'full');
  v_old jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
  v_new jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
  v_row jsonb := coalesce(v_new, v_old);
  v_ignored text[] := ARRAY[
    'updated_at', 'updated_by', 'id_user_last_modified'
  ];
  v_changed text[];
  v_changes jsonb;
  v_clinic_id uuid;
  v_parts text[];
  v_actor record;
BEGIN
  -- Which columns changed (UPDATE), ignoring bookkeeping columns.
  IF TG_OP = 'UPDATE' THEN
    SELECT coalesce(array_agg(n.key ORDER BY n.key), ARRAY[]::text[])
      INTO v_changed
      FROM jsonb_each(v_new) n
     WHERE n.key <> ALL (v_ignored)
       AND n.value IS DISTINCT FROM (v_old -> n.key);

    IF cardinality(v_changed) = 0 THEN
      RETURN NULL;
    END IF;
  END IF;

  -- Change detail.
  IF v_detail = 'redact' THEN
    v_changes := jsonb_build_object(
      'columns',
      to_jsonb(coalesce(
        v_changed,
        ARRAY(SELECT jsonb_object_keys(v_row) ORDER BY 1)
      ))
    );
  ELSIF TG_OP = 'INSERT' THEN
    v_changes := jsonb_build_object('new', v_new);
  ELSIF TG_OP = 'DELETE' THEN
    v_changes := jsonb_build_object('old', v_old);
  ELSE
    SELECT jsonb_build_object(
             'old', jsonb_object_agg(k, v_old -> k),
             'new', jsonb_object_agg(k, v_new -> k)
           )
      INTO v_changes
      FROM unnest(v_changed) AS k;
  END IF;

  -- Tenant.
  IF v_source = 'self' THEN
    v_clinic_id := (v_row ->> 'id')::uuid;
  ELSIF v_source = 'none' THEN
    v_clinic_id := NULL;
  ELSIF v_source LIKE 'parent:%' THEN
    v_parts := string_to_array(v_source, ':');
    IF v_row ->> v_parts[3] IS NOT NULL THEN
      -- Parent may already be gone during a cascading delete; then NULL.
      EXECUTE format(
        'SELECT clinic_id FROM public.%I WHERE id = $1',
        v_parts[2]
      )
        INTO v_clinic_id
        USING (v_row ->> v_parts[3])::uuid;
    END IF;
  ELSE
    v_clinic_id := nullif(v_row ->> 'clinic_id', '')::uuid;
  END IF;

  SELECT * INTO v_actor FROM public.audit_resolve_actor();

  INSERT INTO public.audit_logs (
    clinic_id,
    actor_staff_id,
    actor_role,
    actor_clinic_role,
    action,
    table_name,
    record_id,
    changes,
    via_admin_override
  ) VALUES (
    v_clinic_id,
    v_actor.actor_staff_id,
    v_actor.actor_role,
    v_actor.actor_clinic_role,
    lower(TG_OP),
    TG_TABLE_NAME,
    v_row ->> 'id',
    v_changes,
    v_actor.actor_role = 'platform_admin' AND v_clinic_id IS NOT NULL
  );

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_row_change() FROM PUBLIC;


-- =========================================================
-- ATTACH TO AUDITED TABLES
-- =========================================================

-- Platform tables
CREATE TRIGGER audit_clinics
  AFTER INSERT OR UPDATE OR DELETE ON public.clinics
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('self', 'full');

CREATE TRIGGER audit_subscription_plans
  AFTER INSERT OR UPDATE OR DELETE ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('none', 'full');

-- Clinic configuration
CREATE TRIGGER audit_staff
  AFTER INSERT OR UPDATE OR DELETE ON public.staff
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'full');

CREATE TRIGGER audit_branches
  AFTER INSERT OR UPDATE OR DELETE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'full');

CREATE TRIGGER audit_doctors
  AFTER INSERT OR UPDATE OR DELETE ON public.doctors
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'full');

CREATE TRIGGER audit_doctor_branches
  AFTER INSERT OR UPDATE OR DELETE ON public.doctor_branches
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'full');

CREATE TRIGGER audit_doctor_branch_services
  AFTER INSERT OR UPDATE OR DELETE ON public.doctor_branch_services
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('parent:doctor_branches:doctor_branch_id', 'full');

CREATE TRIGGER audit_doctor_working_hours
  AFTER INSERT OR UPDATE OR DELETE ON public.doctor_working_hours
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('parent:doctor_branches:doctor_branch_id', 'full');

CREATE TRIGGER audit_doctor_unavailable_times
  AFTER INSERT OR UPDATE OR DELETE ON public.doctor_unavailable_times
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'full');

CREATE TRIGGER audit_services
  AFTER INSERT OR UPDATE OR DELETE ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'full');

CREATE TRIGGER audit_roles
  AFTER INSERT OR UPDATE OR DELETE ON public.roles
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'full');

CREATE TRIGGER audit_role_permissions
  AFTER INSERT OR UPDATE OR DELETE ON public.role_permissions
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('parent:roles:role_id', 'full');

CREATE TRIGGER audit_staff_roles
  AFTER INSERT OR UPDATE OR DELETE ON public.staff_roles
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('parent:roles:role_id', 'full');

CREATE TRIGGER audit_clinic_settings
  AFTER INSERT OR UPDATE OR DELETE ON public.clinic_settings
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'full');

CREATE TRIGGER audit_email_templates
  AFTER INSERT OR UPDATE OR DELETE ON public.email_templates
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'full');

-- Patient data: column names only, never values (RA 10173 SPI).
CREATE TRIGGER audit_bookings
  AFTER INSERT OR UPDATE OR DELETE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'redact');

CREATE TRIGGER audit_booking_services
  AFTER INSERT OR UPDATE OR DELETE ON public.booking_services
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('parent:bookings:booking_id', 'full');


-- =========================================================
-- RLS: read-only; owners see their clinic, platform admins see all.
-- Inserts happen through SECURITY DEFINER triggers or the service role.
-- =========================================================

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM anon, authenticated;
REVOKE ALL ON public.audit_logs FROM anon;
GRANT SELECT ON public.audit_logs TO authenticated;

CREATE POLICY audit_logs_select_platform_admin
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.get_current_staff_role() = 'platform_admin');

CREATE POLICY audit_logs_select_clinic_owner
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (
    clinic_id IS NOT NULL
    AND EXISTS (
      SELECT 1
        FROM public.staff s
       WHERE s.id = (SELECT auth.uid())
         AND s.role = 'clinic_user'
         AND s.clinic_role = 'owner'
         AND s.clinic_id = audit_logs.clinic_id
    )
  );
