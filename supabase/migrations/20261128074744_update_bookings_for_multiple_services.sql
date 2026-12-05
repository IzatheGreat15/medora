
-- =====================================================
-- 1. Create booking_services table
-- =====================================================

CREATE TABLE public.booking_services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    booking_id UUID NOT NULL
        REFERENCES public.bookings(id)
        ON DELETE CASCADE,

    service_id UUID NOT NULL,
    doctor_id UUID NOT NULL,

    appointment_time TIME NOT NULL,

    service_name TEXT NOT NULL,
    service_price NUMERIC NOT NULL DEFAULT 0,
    service_duration INT4 NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================
-- 2. Migrate existing booking service data
-- =====================================================

INSERT INTO public.booking_services (
    booking_id,
    service_id,
    doctor_id,
    appointment_time,
    service_name,
    service_price,
    service_duration
)
SELECT
    id,
    service_id,
    doctor_id,
    appointment_time,
    service_name,
    service_price,
    service_duration
FROM public.bookings;

-- =====================================================
-- 3. Add indexes
-- =====================================================

CREATE INDEX idx_booking_services_booking_id
    ON public.booking_services(booking_id);

CREATE INDEX idx_booking_services_doctor_id
    ON public.booking_services(doctor_id);

CREATE INDEX idx_booking_services_service_id
    ON public.booking_services(service_id);

-- =====================================================
-- 4. Remove service-specific columns from bookings
-- =====================================================

ALTER TABLE public.bookings
    DROP COLUMN doctor_id,
    DROP COLUMN service_id,
    DROP COLUMN appointment_time,
    DROP COLUMN service_name,
    DROP COLUMN service_price,
    DROP COLUMN service_duration;
