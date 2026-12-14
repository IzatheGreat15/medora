CREATE TABLE public.doctor_unavailable_times (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL
    REFERENCES public.clinics(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL
    REFERENCES public.doctors(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT doctor_unavailable_times_valid_dates
    CHECK (end_date >= start_date),
  CONSTRAINT doctor_unavailable_times_valid_times
    CHECK (end_time > start_time),
  CONSTRAINT doctor_unavailable_times_reason_not_empty
    CHECK (LENGTH(TRIM(reason)) > 0)
);

CREATE INDEX idx_doctor_unavailable_times_doctor_dates
  ON public.doctor_unavailable_times(doctor_id, start_date, end_date);

CREATE TRIGGER doctor_unavailable_times_set_updated_at
BEFORE UPDATE ON public.doctor_unavailable_times
FOR EACH ROW
EXECUTE FUNCTION public.set_doctors_module_updated_at();

ALTER TABLE public.doctor_unavailable_times ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view doctor unavailable times"
ON public.doctor_unavailable_times
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.staff AS s
    WHERE s.id = (SELECT auth.uid())
      AND (
        s.role = 'platform_admin'
        OR (
          s.role = 'clinic_user'
          AND s.clinic_id = public.doctor_unavailable_times.clinic_id
          AND s.clinic_role IN ('owner', 'manager', 'staff')
        )
      )
  )
);
