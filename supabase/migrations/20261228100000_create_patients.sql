-- Patient module: clinic-scoped patient records and a manually maintained
-- patient history. Patients are never hard-deleted by the app; "delete" is an
-- archive (archived_at), so history and audit trails are retained.

-- =========================================================
-- PATIENTS
-- =========================================================

CREATE TABLE public.patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  clinic_id UUID NOT NULL
    REFERENCES public.clinics(id) ON DELETE CASCADE,

  first_name TEXT NOT NULL,
  middle_name TEXT,
  last_name TEXT NOT NULL,
  birthday DATE NOT NULL,
  sex TEXT NOT NULL,
  mobile TEXT,
  email TEXT,
  address TEXT,

  -- NULL = active, otherwise the time the record was archived.
  archived_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  created_by UUID REFERENCES public.staff(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.staff(id) ON DELETE SET NULL,

  CONSTRAINT patients_first_name_not_empty
    CHECK (LENGTH(TRIM(first_name)) > 0),

  CONSTRAINT patients_last_name_not_empty
    CHECK (LENGTH(TRIM(last_name)) > 0),

  CONSTRAINT patients_sex_valid
    CHECK (sex IN ('Male', 'Female')),

  CONSTRAINT patients_birthday_not_future
    CHECK (birthday <= CURRENT_DATE + 1)
);

CREATE INDEX idx_patients_clinic_id
  ON public.patients(clinic_id);

CREATE INDEX idx_patients_clinic_archived
  ON public.patients(clinic_id, archived_at);

CREATE INDEX idx_patients_clinic_name
  ON public.patients(clinic_id, LOWER(last_name), LOWER(first_name));

ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;

-- Clinic users can view patients of their own clinic.
CREATE POLICY "Clinic users can view their own patients"
ON public.patients
FOR SELECT
TO authenticated
USING (
  clinic_id = (
    SELECT s.clinic_id
    FROM public.staff AS s
    WHERE s.id = (SELECT auth.uid())
      AND s.role = 'clinic_user'
      AND s.clinic_role IN ('owner', 'manager', 'staff')
  )
);

CREATE OR REPLACE FUNCTION public.set_patients_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER patients_set_updated_at
BEFORE UPDATE ON public.patients
FOR EACH ROW
EXECUTE FUNCTION public.set_patients_updated_at();

-- =========================================================
-- PATIENT HISTORY ENTRIES
-- =========================================================

CREATE TABLE public.patient_history_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  clinic_id UUID NOT NULL
    REFERENCES public.clinics(id) ON DELETE CASCADE,

  patient_id UUID NOT NULL
    REFERENCES public.patients(id) ON DELETE CASCADE,

  -- Clinic business date (Asia/Manila) the entry refers to.
  entry_date DATE NOT NULL,
  title TEXT NOT NULL,
  details TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  created_by UUID REFERENCES public.staff(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.staff(id) ON DELETE SET NULL,

  CONSTRAINT patient_history_title_not_empty
    CHECK (LENGTH(TRIM(title)) > 0)
);

CREATE INDEX idx_patient_history_clinic_patient
  ON public.patient_history_entries(clinic_id, patient_id, entry_date DESC);

ALTER TABLE public.patient_history_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Clinic users can view their own patient history"
ON public.patient_history_entries
FOR SELECT
TO authenticated
USING (
  clinic_id = (
    SELECT s.clinic_id
    FROM public.staff AS s
    WHERE s.id = (SELECT auth.uid())
      AND s.role = 'clinic_user'
      AND s.clinic_role IN ('owner', 'manager', 'staff')
  )
);

CREATE OR REPLACE FUNCTION public.set_patient_history_entries_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER patient_history_entries_set_updated_at
BEFORE UPDATE ON public.patient_history_entries
FOR EACH ROW
EXECUTE FUNCTION public.set_patient_history_entries_updated_at();

-- =========================================================
-- AUDIT: patient data is sensitive personal information (RA 10173),
-- so audit rows keep changed column names only, never values.
-- =========================================================

CREATE TRIGGER audit_patients
  AFTER INSERT OR UPDATE OR DELETE ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'redact');

CREATE TRIGGER audit_patient_history_entries
  AFTER INSERT OR UPDATE OR DELETE ON public.patient_history_entries
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'redact');

-- =========================================================
-- Grant the new permissions to existing "Clinic Owner" roles, matching the
-- earlier seed. (Owners also receive every registered permission implicitly.)
-- =========================================================

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT r.id, pk.permission_key
FROM public.roles r
CROSS JOIN (
  VALUES
    ('patient.view'),
    ('patient.create'),
    ('patient.update'),
    ('patient.delete')
) AS pk(permission_key)
WHERE LOWER(BTRIM(r.name)) = 'clinic owner'
ON CONFLICT (role_id, permission_key) DO NOTHING;
