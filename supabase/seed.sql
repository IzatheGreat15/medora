-- Local development only. This creates 500 synthetic records in each table
-- that was empty when the seed was designed. Existing data is never replaced.
-- Seeded staff accounts use the password "password" for local sign-in; emails are not queued.
DO $seed$
DECLARE
  table_name text;
  has_rows boolean;
  i integer;
  clinic_id uuid;
  branch_id uuid;
  doctor_id uuid;
  service_id uuid;
  assignment_id uuid;
  staff_id uuid;
  staff_email text;
  identity_id uuid;
  password_hash text;
  booking_id uuid;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'booking_services', 'bookings', 'branches', 'clinic_settings', 'clinics',
    'doctor_branch_services', 'doctor_branches', 'doctor_working_hours',
    'doctors', 'emails', 'services', 'staff'
  ] LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I)', table_name)
      INTO has_rows;
    IF has_rows THEN
      RAISE EXCEPTION 'Cannot seed: public.% already contains data', table_name;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM auth.users
    WHERE email LIKE 'medora.seed.%@example.invalid'
       OR id IN (
         SELECT md5('medora-local-seed:staff:' || n)::uuid
         FROM generate_series(1, 500) AS n
       )
  ) THEN
    RAISE EXCEPTION 'Cannot seed: synthetic auth users already exist';
  END IF;

  PERFORM set_config(
    'search_path',
    current_setting('search_path') || ', extensions',
    true
  );
  password_hash := crypt('password', gen_salt('bf', 10));

  FOR i IN 1..500 LOOP
    clinic_id := md5('medora-local-seed:clinic:' || i)::uuid;
    branch_id := md5('medora-local-seed:branch:' || i)::uuid;
    doctor_id := md5('medora-local-seed:doctor:' || i)::uuid;
    service_id := md5('medora-local-seed:service:' || i)::uuid;
    assignment_id := md5('medora-local-seed:assignment:' || i)::uuid;
    staff_id := md5('medora-local-seed:staff:' || i)::uuid;
    staff_email := 'medora.seed.' || i || '@example.invalid';
    identity_id := md5('medora-local-seed:identity:' || i)::uuid;

    INSERT INTO public.clinics (id, name, contact_email, status)
    VALUES (clinic_id, 'Demo Clinic ' || i, 'clinic.' || i || '@example.invalid', 'active');

    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      banned_until,
      raw_app_meta_data,
      raw_user_meta_data,
      confirmation_token,
      recovery_token,
      email_change,
      email_change_token_new,
      email_change_token_current,
      phone_change,
      phone_change_token,
      reauthentication_token,
      is_sso_user,
      is_anonymous,
      created_at,
      updated_at
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      staff_id,
      'authenticated',
      'authenticated',
      staff_email,
      password_hash,
      now(),
      NULL,
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object(
        'sub', staff_id::text,
        'email', staff_email,
        'email_verified', true,
        'phone_verified', false
      ),
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      false,
      false,
      now(),
      now()
    );

    INSERT INTO auth.identities (
      id,
      user_id,
      provider_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    ) VALUES (
      identity_id,
      staff_id,
      staff_id::text,
      jsonb_build_object(
        'sub', staff_id::text,
        'email', staff_email,
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      now(),
      now(),
      now()
    );

    INSERT INTO public.staff (id, clinic_id, first_name, last_name, role, clinic_role)
    VALUES (staff_id, clinic_id, 'Demo', 'Staff ' || i, 'clinic_user', 'owner');

    INSERT INTO public.clinic_settings (clinic_id)
    VALUES (clinic_id);

    INSERT INTO public.branches (id, clinic_id, name, code, address, phone)
    VALUES (branch_id, clinic_id, 'Demo Branch ' || i, 'DEMO-' || i,
      'Demo Address ' || i, '0000000000');

    INSERT INTO public.doctors (id, clinic_id, name, specialty, email)
    VALUES (doctor_id, clinic_id, 'Demo Doctor ' || i, 'General Practice',
      'doctor.' || i || '@example.invalid');

    INSERT INTO public.services (id, clinic_id, name, duration, rate)
    VALUES (service_id, clinic_id, 'Demo Consultation ' || i, 30, 500);

    INSERT INTO public.doctor_branches (id, clinic_id, doctor_id, branch_id)
    VALUES (assignment_id, clinic_id, doctor_id, branch_id);

    INSERT INTO public.doctor_branch_services (doctor_branch_id, service_id)
    VALUES (assignment_id, service_id);

    INSERT INTO public.doctor_working_hours (doctor_branch_id, day_of_week, start_time, end_time)
    VALUES (assignment_id, 1, '09:00', '17:00');

    booking_id := md5('medora-local-seed:booking:' || i)::uuid;

    INSERT INTO public.bookings (
      id, clinic_id, branch_id, patient_full_name,
      patient_email, patient_phone, appointment_date
    ) VALUES (
      booking_id, clinic_id, branch_id, 'Demo Patient ' || i,
      'patient.' || i || '@example.invalid', '0000000000',
      current_date + (i % 30)
    );

    INSERT INTO public.booking_services (
      booking_id, service_id, doctor_id, appointment_time,
      service_name, service_price, service_duration
    ) VALUES (
      booking_id, service_id, doctor_id, '10:00',
      'Demo Consultation ' || i, 500, 30
    );

    INSERT INTO public.emails (
      clinic_id, recipient_email, recipient_name, subject, body_html,
      status, sent_at
    ) VALUES (
      clinic_id, 'patient.' || i || '@example.invalid', 'Demo Patient ' || i,
      'Demo email ' || i, '<p>Local development fixture; not a real email.</p>',
      'sent', now()
    );
  END LOOP;
END
$seed$;
