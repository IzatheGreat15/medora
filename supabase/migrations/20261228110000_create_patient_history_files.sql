-- Files attached to patient history entries. File bytes live in a private
-- storage bucket; this table holds the metadata. Files are only ever served
-- through short-lived signed URLs created after a permission and tenant check.

-- =========================================================
-- PRIVATE BUCKET
-- =========================================================

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'patient-files',
  'patient-files',
  FALSE,
  4194304,
  ARRAY[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- =========================================================
-- METADATA TABLE
-- =========================================================

CREATE TABLE public.patient_history_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  clinic_id UUID NOT NULL
    REFERENCES public.clinics(id) ON DELETE CASCADE,

  patient_id UUID NOT NULL
    REFERENCES public.patients(id) ON DELETE CASCADE,

  entry_id UUID NOT NULL
    REFERENCES public.patient_history_entries(id) ON DELETE CASCADE,

  -- Object path inside the patient-files bucket:
  -- <clinic_id>/<patient_id>/<entry_id>/<file_id>-<sanitized name>
  storage_path TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES public.staff(id) ON DELETE SET NULL,

  CONSTRAINT patient_history_files_name_not_empty
    CHECK (LENGTH(TRIM(file_name)) > 0),

  CONSTRAINT patient_history_files_size_valid
    CHECK (size_bytes > 0 AND size_bytes <= 4194304)
);

CREATE INDEX idx_patient_history_files_entry
  ON public.patient_history_files(clinic_id, entry_id);

CREATE INDEX idx_patient_history_files_patient
  ON public.patient_history_files(clinic_id, patient_id);

ALTER TABLE public.patient_history_files ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Clinic users can view their own patient history files"
ON public.patient_history_files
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

-- Patient data: audit column names only, never values (RA 10173).
CREATE TRIGGER audit_patient_history_files
  AFTER INSERT OR UPDATE OR DELETE ON public.patient_history_files
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'redact');
