-- Seed a full-permission "Clinic Owner" role for every existing clinic and
-- assign it to every clinic user.

insert into public.roles (clinic_id, name)
select c.id, 'Clinic Owner'
from public.clinics c
where not exists (
  select 1
  from public.roles r
  where r.clinic_id = c.id
    and lower(btrim(r.name)) = 'clinic owner'
);

with permission_keys(permission_key) as (
  values
    ('branch.view'),
    ('branch.create'),
    ('branch.update'),
    ('branch.delete'),
    ('doctor.view'),
    ('doctor.create'),
    ('doctor.update'),
    ('doctor.delete'),
    ('service.view'),
    ('service.create'),
    ('service.update'),
    ('service.delete'),
    ('booking.view'),
    ('booking.create'),
    ('booking.update'),
    ('staff.view'),
    ('staff.create'),
    ('staff.update'),
    ('staff.delete'),
    ('role.view'),
    ('role.create'),
    ('role.update'),
    ('role.delete'),
    ('email_template.view'),
    ('email_template.update'),
    ('clinic_settings.view'),
    ('clinic_settings.update')
),
clinic_owner_roles as (
  select r.id, r.clinic_id
  from public.roles r
  where lower(btrim(r.name)) = 'clinic owner'
    and r.clinic_id in (select id from public.clinics)
)
insert into public.role_permissions (role_id, permission_key)
select cor.id, pk.permission_key
from clinic_owner_roles cor
cross join permission_keys pk
on conflict (role_id, permission_key) do nothing;

insert into public.staff_roles (staff_id, role_id)
select s.id, r.id
from public.staff s
join public.roles r
  on r.clinic_id = s.clinic_id
 and lower(btrim(r.name)) = 'clinic owner'
where s.role = 'clinic_user'
  and s.clinic_id is not null
on conflict (staff_id, role_id) do nothing;
