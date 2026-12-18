-- Epic 9: Clinic-scoped Object-Based RBAC tables

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name text not null,
  created_by uuid references public.staff(id) on delete set null,
  updated_by uuid references public.staff(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index roles_clinic_id_lower_name_idx
  on public.roles (clinic_id, lower(trim(name)));

create index roles_clinic_id_idx on public.roles (clinic_id);

create table public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_key text not null,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_key)
);

create table public.staff_roles (
  staff_id uuid not null references public.staff(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (staff_id, role_id)
);

create index staff_roles_role_id_idx on public.staff_roles (role_id);

alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.staff_roles enable row level security;

create policy "Clinic users can read own clinic roles"
  on public.roles
  for select
  using (
    exists (
      select 1 from public.staff s
      where s.id = auth.uid()
        and s.role = 'clinic_user'
        and s.clinic_id = roles.clinic_id
    )
  );

create policy "Clinic users can read own clinic role_permissions"
  on public.role_permissions
  for select
  using (
    exists (
      select 1 from public.roles r
      join public.staff s on s.clinic_id = r.clinic_id
      where r.id = role_permissions.role_id
        and s.id = auth.uid()
        and s.role = 'clinic_user'
    )
  );

create policy "Clinic users can read own clinic staff_roles"
  on public.staff_roles
  for select
  using (
    exists (
      select 1 from public.staff target
      join public.staff actor on actor.clinic_id = target.clinic_id
      where target.id = staff_roles.staff_id
        and actor.id = auth.uid()
        and actor.role = 'clinic_user'
    )
  );
