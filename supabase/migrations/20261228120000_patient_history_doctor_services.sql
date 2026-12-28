-- Patient history entries record the doctor(s) and service(s) of a visit
-- instead of a free-text title. Each entry has one or more
-- (doctor, service) lines. Names are copied onto the line so the history
-- stays readable if a doctor or service is later renamed or deleted.

-- The free-text title is replaced by the doctor/service lines.
ALTER TABLE public.patient_history_entries
  DROP CONSTRAINT IF EXISTS patient_history_title_not_empty;

ALTER TABLE public.patient_history_entries
  DROP COLUMN IF EXISTS title;

CREATE TABLE public.patient_history_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  clinic_id UUID NOT NULL
    REFERENCES public.clinics(id) ON DELETE CASCADE,

  patient_id UUID NOT NULL
    REFERENCES public.patients(id) ON DELETE CASCADE,

  entry_id UUID NOT NULL
    REFERENCES public.patient_history_entries(id) ON DELETE CASCADE,

  doctor_id UUID
    REFERENCES public.doctors(id) ON DELETE SET NULL,

  service_id UUID
    REFERENCES public.services(id) ON DELETE SET NULL,

  doctor_name TEXT NOT NULL,
  service_name TEXT NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES public.staff(id) ON DELETE SET NULL,

  CONSTRAINT patient_history_services_doctor_name_not_empty
    CHECK (LENGTH(TRIM(doctor_name)) > 0),

  CONSTRAINT patient_history_services_service_name_not_empty
    CHECK (LENGTH(TRIM(service_name)) > 0)
);

CREATE INDEX idx_patient_history_services_entry
  ON public.patient_history_services(clinic_id, entry_id);

CREATE INDEX idx_patient_history_services_patient
  ON public.patient_history_services(clinic_id, patient_id);

ALTER TABLE public.patient_history_services ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Clinic users can view their own patient history services"
ON public.patient_history_services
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
CREATE TRIGGER audit_patient_history_services
  AFTER INSERT OR UPDATE OR DELETE ON public.patient_history_services
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('column', 'redact');
