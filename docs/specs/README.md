# Feature spec catalog

Living index for both V-Model loops: [workable_implementation.md](../agentic_workflows/workable_implementation.md) (forward) and [retrofit_existing_features.md](../agentic_workflows/retrofit_existing_features.md) (retrofit).

## Terms

Specs use these terms with one meaning each. Bare "admin" is not used.

| Term | Meaning | Stored today as |
|---|---|---|
| **Platform Admin** | A Medora staff account that runs the platform. It belongs to no clinic, and enters one only through override mode. | `staff.role = 'platform_admin'`, `staff.clinic_id IS NULL` |
| **Clinic Admin** | The person who runs one clinic. The same as the clinic's "owner" (product decision, 2027-01-01). A clinic may briefly have none (created without an invitation). | `staff.role = 'clinic_user'`, `clinic_role = 'owner'`; later the locked Clinic Admin role (F9.4) |
| **Manager**, **Staff** | The other clinic user types. The **Manager role** and **Staff role** are clinic roles of the same names; holding the user type does not by itself grant the role. | `clinic_role = 'manager'` / `'staff'` |
| **Clinic user** | Anyone who belongs to a clinic: Clinic Admin, Manager or Staff (later Doctor). | `staff.role = 'clinic_user'` |
| **Override mode** | A Platform Admin's time-limited, audited session inside one clinic (F4.3). | signed `medora_admin_clinic_ctx` cookie |
| **Role template** | A platform-wide role blueprint that belongs to no clinic; copied once into each new clinic. | `roles` row with `clinic_id IS NULL` (S9.3.7) |
| **Clinic role** | A role that belongs to one clinic. | `roles` row with a `clinic_id` |

Status values — **Spec**: Undocumented / As-is specced / Forward specced (mapping the spec frontmatter `status: draft | as-is | forward`). **Tests**: None / Characterized / Covered. **Verified**: — / Yes.

| Feature | Spec | Tests | Verified | Notes |
|---|---|---|---|---|
| Bookings (public booking, staff management, patient response) | As-is specced (12 stories, F1.1–F1.3) | Partial (function/frontend characterization and 16 E2E cases; database cases require isolated Supabase configuration) | — | [F1.1 public booking (5 stories)](../FEATURE_INVENTORY.md#f11--public-online-booking-tf) · [F1.2 staff management (5 stories)](../FEATURE_INVENTORY.md#f12--staff-booking-management-em) · [F1.3 patient response (2 stories)](../FEATURE_INVENTORY.md#f13--patient-response-to-an-updated-booking-tf) |
| Transactional email | Undocumented | None | — | Template rendering, queued delivery, and Gmail sender setup (includes Google OAuth routes `F5.4`); isolate external side effects with `EMAIL_TRANSPORT=sink` |
| Auth | Undocumented | None | — | Credential authentication, password lifecycle, and authorization boundaries (`F6.1`, `F6.3`, `F6.4`; `F6.2` retired) |
| Settings (staff, email templates) | Undocumented | None | — | |
| Audit logs (view, filter, export) | Forward specced (3 stories, F3.4) | None | — | [F3.4 audit logs](../FEATURE_INVENTORY.md#f34--audit-logs-ra) · adds `audit_log.view` / `audit_log.export` to the RBAC registry ([S9.1.1](./9_rbac/9.1_roles_and_permissions/9.1.1_roles_crud.md)) |
| Platform admin (clinics, subscription plans) | Retrofit started (S4.1.2 as-is spec) | None | — | [S4.1.2](./4_platform_administration/4.1_clinics/4.1.2_create_a_clinic_and_invite_an_administrator.md) · create a clinic and invite its Clinic Admin |
| Platform admin clinic access (override) | Forward specced (3 stories, F4.3) | None | — | [F4.3 platform admin clinic access](../FEATURE_INVENTORY.md#f43--platform-admin-clinic-access-ac) · completes `[M-08]`; patient-data objects excluded (RA 10173) |
| Branches / doctors / services (clinic CRUD) | As-is specced (20 stories, F2.1–F2.3) | Characterized (function/frontend/integration/E2E passing) | Yes | [F2.1 branches (6 stories)](../FEATURE_INVENTORY.md#f21--branches-em) · [F2.2 doctors (8 stories)](../FEATURE_INVENTORY.md#f22--doctors-em) · [F2.3 services (6 stories)](../FEATURE_INVENTORY.md#f23--services-em) |
| Dashboard | As-is specced (1 story, S7.1.6; S7.1.1–S7.1.5 & F7.2 unspecced) | Partial (frontend/function characterization passing for S7.1.6) | — | [F7.1 dashboard overview (S7.1.6)](../FEATURE_INVENTORY.md#f71--dashboard-overview-ra) |
| Help center | Undocumented | None | — | Mostly content |
| Role-Based Access Control (RBAC) | Forward specced (6 stories, F9.1–F9.2) | Partial (unit/function/frontend and local-Supabase integration passing; E2E written, pending isolated Supabase E2E DB) | — | [F9.1 roles & permissions](../FEATURE_INVENTORY.md#f91--roles-permissions--staff-assignment-em-ac) · [F9.2 clinic-wide object enforcement](../FEATURE_INVENTORY.md#f92--clinic-wide-object-enforcement-ac) |
| RBAC & tenancy hardening | Forward specced (7 stories, F9.3) | None | — | [F9.3 hardening](../FEATURE_INVENTORY.md#f93--rbac--tenancy-hardening-ac) · owner-only role CRUD and assignment, non-owner role move, template roles on clinic creation, same-clinic DB guards, RLS second layer, no implicit platform-admin permissions |
| Audit trail recording | Forward specced (3 stories, F3.5) | None | — | [F3.5 audit trail recording](../FEATURE_INVENTORY.md#f35--audit-trail-recording-tf) · email-change entries, composite record IDs, cascaded-delete clinic |

Update a row when a loop phase completes for that feature. Spec files follow `docs/specs/{epic_number}_{epic_name}/{feature_number}_{feature_name}/{story_number}_{story_name}.md`.
