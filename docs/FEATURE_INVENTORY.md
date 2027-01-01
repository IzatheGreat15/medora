# Medora feature inventory (Epic -> Feature -> Story)

Reverse-engineered from the current codebase on 2026-11-30. This inventory describes product capabilities, not a one-to-one list of implementation functions. Technical details that do not deliver an independent outcome belong in a story's acceptance criteria, not in separate stories.

Each active story has a user-centered statement in the form **"As a `<persona>`, I can `<capability>`, so that `<outcome>`."** Use a specific persona where known. For genuine background operations, use "As the system, I need to..." only for an externally meaningful operational outcome. This follows [story_breakdown.md](./agentic_workflows/story_breakdown.md) (SB11).

Inventory IDs (`E#`, `F#`, `S#`) are stable traceability IDs, distinct from spec IDs (`R/B/T/V`) and governance rule IDs (`G/W/R/S/T/O/SB`). Retired IDs are kept in the tombstone section and must not be reused (SB9, GOVERNANCE G11).

**Status:** Spec: `—` none, `as-is` current behavior documented, `forward` proposed behavior. Tests: `—` none, `partial` some behaviors covered. A linked spec or test does not imply full story coverage.

**Archetypes:** **EM** entity management · **TF** transactional flow · **RA** read/analytics/content · **AC** access control.

---

## E1 · Bookings & Appointments
Patient-facing appointment requests and clinic staff management of booking status and changes.

### F1.1 · Public online booking (TF)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S1.1.1 | Browse booking options | As a patient, I can browse available branches, services, and doctors, so that I can choose the care I need. | [As-is spec](./specs/1_bookings_appointments/1.1_public_online_booking/1.1.1_browse_booking_options.md) | [Function](../tests/functions/public_online_booking/public-booking-actions.test.ts) · [Frontend](../tests/frontend/public_online_booking/public-booking-components.test.tsx) · [E2E](../tests/e2e/public_online_booking/public-booking.spec.ts) |
| S1.1.2 | Choose an available slot | As a patient, I can choose an available appointment time, so that I can request a visit that fits my schedule. | [As-is spec](./specs/1_bookings_appointments/1.1_public_online_booking/1.1.2_choose_an_available_slot.md) | [Function](../tests/functions/public_online_booking/public-booking-actions.test.ts) · [Frontend](../tests/frontend/public_online_booking/public-booking-components.test.tsx) · [E2E](../tests/e2e/public_online_booking/public-booking.spec.ts) |
| S1.1.3 | Enter patient details | As a patient, I can provide my contact and patient details, so that the clinic can identify and follow up on my request. | [As-is spec](./specs/1_bookings_appointments/1.1_public_online_booking/1.1.3_enter_patient_details.md) | [Function](../tests/functions/public_online_booking/public-booking-actions.test.ts) · [Frontend](../tests/frontend/public_online_booking/public-booking-components.test.tsx) |
| S1.1.4 | Review and submit a booking request | As a patient, I can review my selections and submit a booking request, so that the clinic can consider my appointment. | [As-is spec](./specs/1_bookings_appointments/1.1_public_online_booking/1.1.4_review_and_submit_a_booking_request.md) | [Function](../tests/functions/public_online_booking/public-booking-actions.test.ts) · [Frontend](../tests/frontend/public_online_booking/public-booking-components.test.tsx) · [E2E](../tests/e2e/public_online_booking/public-booking.spec.ts) |
| S1.1.5 | See that a request is pending | As a patient, I can see that my submitted request is pending rather than confirmed, so that I do not mistake it for an approved appointment. | [As-is spec](./specs/1_bookings_appointments/1.1_public_online_booking/1.1.5_see_that_a_request_is_pending.md) | [Function](../tests/functions/public_online_booking/public-booking-actions.test.ts) · [Frontend](../tests/frontend/public_online_booking/public-booking-components.test.tsx) |

`S1.1.5` captures the pending-status outcome on submit: public booking submission writes a `Pending` booking, dispatches the best-effort `booking_received` acknowledgment email, and displays a confirmation screen stating the request is awaiting clinic approval (not yet confirmed).

### F1.2 · Staff booking management (EM)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S1.2.1 | List and filter bookings | As clinic staff, I can list and filter my clinic's bookings, so that I can find and manage the appointments that need attention. | [As-is spec](./specs/1_bookings_appointments/1.2_staff_booking_management/1.2.1_list_filter_bookings.md) | [Function](../tests/functions/staff_booking_management/booking-actions.test.ts) · [Frontend](../tests/frontend/staff_booking_management/staff-bookings.test.tsx) · [E2E](../tests/e2e/staff_booking_management/staff-booking-lifecycle.spec.ts) |
| S1.2.2 | Approve a booking | As clinic staff, I can approve a pending booking, so that the patient knows the clinic has accepted the appointment. | [As-is spec](./specs/1_bookings_appointments/1.2_staff_booking_management/1.2.2_approve_booking.md) | [Function](../tests/functions/staff_booking_management/booking-actions.test.ts) · [Frontend](../tests/frontend/staff_booking_management/staff-bookings.test.tsx) |
| S1.2.3 | Decline a booking | As clinic staff, I can decline a pending booking, so that the patient knows the clinic cannot accept the request. | [As-is spec](./specs/1_bookings_appointments/1.2_staff_booking_management/1.2.3_decline_booking.md) | [Function](../tests/functions/staff_booking_management/booking-actions.test.ts) · [Frontend](../tests/frontend/staff_booking_management/staff-bookings.test.tsx) · [E2E](../tests/e2e/staff_booking_management/staff-booking-lifecycle.spec.ts) |
| S1.2.4 | Reschedule a pending booking | As clinic staff, I can correct a pending booking's schedule and details before approval, so that the appointment is accurate when confirmed. | [As-is spec](./specs/1_bookings_appointments/1.2_staff_booking_management/1.2.4_reschedule_booking.md) | [Function](../tests/functions/staff_booking_management/booking-actions.test.ts) · [Frontend](../tests/frontend/staff_booking_management/staff-bookings.test.tsx) · [E2E](../tests/e2e/staff_booking_management/staff-booking-lifecycle.spec.ts) |
| S1.2.5 | Create a booking manually | As clinic staff, I can create a booking on a patient's behalf, so that I can record requests made outside the online booking flow. | [As-is spec](./specs/1_bookings_appointments/1.2_staff_booking_management/1.2.5_manual_create_booking.md) | [Function](../tests/functions/staff_booking_management/booking-actions.test.ts) · [Frontend](../tests/frontend/staff_booking_management/staff-bookings.test.tsx) · [E2E](../tests/e2e/staff_booking_management/staff-booking-lifecycle.spec.ts) |

Staff editing here applies to **Pending** bookings. Approval happens afterward and can send an updated-booking email when the booking was edited.

### F1.3 · Patient response to an updated booking (TF)

The patient-facing response is not a proposal-approval workflow: staff edits a Pending booking, then approval sends the updated-booking email; the patient can review the appointment and cancel it if the change does not work.

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S1.3.1 | Review an updated appointment | As a patient, I can review the appointment details in the updated-booking link, so that I can check the approved schedule before deciding what to do. | [As-is spec](./specs/1_bookings_appointments/1.3_patient_response_to_updated_booking/1.3.1_review_an_updated_appointment.md) | [Function](../tests/functions/patient_response_to_updated_booking/patient-response-actions.test.ts) · [Frontend](../tests/frontend/patient_response_to_updated_booking/patient-response-client.test.tsx) · [E2E](../tests/e2e/patient_response_to_updated_booking/updated-booking-link.spec.ts) |
| S1.3.2 | Cancel an updated appointment | As a patient, I can cancel an approved appointment that was updated by the clinic, so that I am not committed to a schedule that no longer works for me. | [As-is spec](./specs/1_bookings_appointments/1.3_patient_response_to_updated_booking/1.3.2_cancel_an_updated_appointment.md) | [Function](../tests/functions/patient_response_to_updated_booking/patient-response-actions.test.ts) · [Frontend](../tests/frontend/patient_response_to_updated_booking/patient-response-client.test.tsx) · [E2E](../tests/e2e/patient_response_to_updated_booking/updated-booking-link.spec.ts) |

## E2 · Clinic Configuration
Clinic administrators configure branches, doctors, and services that are used to offer appointments.

### F2.1 · Branches (EM)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S2.1.1 | Create a branch | As a clinic administrator, I can create a branch with its code, contact details, and hours, so that patients can book at the right location. | [As-is spec](./specs/2_clinic_configuration/2.1_branches/2.1.1_create_a_branch.md) | [Function](../tests/functions/branches/branch-actions.test.ts) · [Frontend](../tests/frontend/branches/branches-ui.test.tsx) · [Integration](../tests/integration/branches/branches.integration.test.ts) · [E2E](../tests/e2e/branches/branches.spec.ts) |
| S2.1.2 | List and view branches | As a clinic administrator, I can list and view my clinic's branches, so that I can manage its locations. | [As-is spec](./specs/2_clinic_configuration/2.1_branches/2.1.2_list_and_view_branches.md) | [Function](../tests/functions/branches/branch-actions.test.ts) · [Frontend](../tests/frontend/branches/branches-ui.test.tsx) · [Integration](../tests/integration/branches/branches.integration.test.ts) · [E2E](../tests/e2e/branches/branches.spec.ts) |
| S2.1.3 | Update a branch | As a clinic administrator, I can update a branch's details and hours, so that its booking information stays accurate. | [As-is spec](./specs/2_clinic_configuration/2.1_branches/2.1.3_update_a_branch.md) | [Function](../tests/functions/branches/branch-actions.test.ts) · [Frontend](../tests/frontend/branches/branches-ui.test.tsx) · [Integration](../tests/integration/branches/branches.integration.test.ts) · [E2E](../tests/e2e/branches/branches.spec.ts) |
| S2.1.4 | Activate or deactivate a branch | As a clinic administrator, I can change a branch's active status, so that only locations currently offering appointments are available. | [As-is spec](./specs/2_clinic_configuration/2.1_branches/2.1.4_activate_or_deactivate_a_branch.md) | [Function](../tests/functions/branches/branch-actions.test.ts) · [Frontend](../tests/frontend/branches/branches-ui.test.tsx) |
| S2.1.5 | Delete a branch | As a clinic administrator, I can remove a branch that is no longer needed, so that the clinic's location list stays current. | [As-is spec](./specs/2_clinic_configuration/2.1_branches/2.1.5_delete_a_branch.md) | [Function](../tests/functions/branches/branch-actions.test.ts) · [Frontend](../tests/frontend/branches/branches-ui.test.tsx) · [Integration](../tests/integration/branches/branches.integration.test.ts) · [E2E](../tests/e2e/branches/branches.spec.ts) |
| S2.1.6 | View branch plan allowance | As a clinic administrator, I can see branch usage against my plan allowance, so that I can plan locations within my subscription. | [As-is spec](./specs/2_clinic_configuration/2.1_branches/2.1.6_view_branch_plan_allowance.md) | [Function](../tests/functions/branches/branch-actions.test.ts) · [Frontend](../tests/frontend/branches/branches-ui.test.tsx) |

The branch page displays the count and plan allowance. The current review did not establish equivalent server-side enforcement in the create action; do not treat enforcement as verified by this story statement.

### F2.2 · Doctors (EM)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S2.2.1 | Create a doctor | As a clinic administrator, I can add a doctor to my clinic, so that patients can book appointments with them. | [As-is spec](./specs/2_clinic_configuration/2.2_doctors/2.2.1_create_a_doctor.md) | [Function](../tests/functions/doctors/doctor-actions.test.ts) · [Frontend](../tests/frontend/doctors/doctors-ui.test.tsx) · [Integration](../tests/integration/doctors/doctors.integration.test.ts) · [E2E](../tests/e2e/doctors/doctors.spec.ts) |
| S2.2.2 | List and view doctors | As a clinic administrator, I can list and view my clinic's doctors, so that I can manage the care team. | [As-is spec](./specs/2_clinic_configuration/2.2_doctors/2.2.2_list_and_view_doctors.md) | [Function](../tests/functions/doctors/doctor-actions.test.ts) · [Frontend](../tests/frontend/doctors/doctors-ui.test.tsx) · [Integration](../tests/integration/doctors/doctors.integration.test.ts) |
| S2.2.3 | Update a doctor | As a clinic administrator, I can update a doctor's profile and contact details, so that patients and staff see current information. | [As-is spec](./specs/2_clinic_configuration/2.2_doctors/2.2.3_update_a_doctor.md) | [Function](../tests/functions/doctors/doctor-actions.test.ts) · [Frontend](../tests/frontend/doctors/doctors-ui.test.tsx) · [Integration](../tests/integration/doctors/doctors.integration.test.ts) · [E2E](../tests/e2e/doctors/doctors.spec.ts) |
| S2.2.4 | Delete a doctor | As a clinic administrator, I can remove a doctor who no longer works at the clinic, so that the active roster stays accurate. | [As-is spec](./specs/2_clinic_configuration/2.2_doctors/2.2.4_delete_a_doctor.md) | [Function](../tests/functions/doctors/doctor-actions.test.ts) · [Frontend](../tests/frontend/doctors/doctors-ui.test.tsx) · [Integration](../tests/integration/doctors/doctors.integration.test.ts) · [E2E](../tests/e2e/doctors/doctors.spec.ts) |
| S2.2.5 | Assign doctors to branches | As a clinic administrator, I can assign a doctor to one or more branches, so that patients can find them at the locations where they work. | [As-is spec](./specs/2_clinic_configuration/2.2_doctors/2.2.5_assign_doctors_to_branches.md) | [Function](../tests/functions/doctors/doctor-actions.test.ts) · [Frontend](../tests/frontend/doctors/doctors-ui.test.tsx) · [Integration](../tests/integration/doctors/doctors.integration.test.ts) |
| S2.2.6 | Set doctor working hours | As a clinic administrator, I can set a doctor's working hours, so that booking availability reflects when they can see patients. | [As-is spec](./specs/2_clinic_configuration/2.2_doctors/2.2.6_set_doctor_working_hours.md) | [Function](../tests/functions/doctors/doctor-actions.test.ts) · [Frontend](../tests/frontend/doctors/doctors-ui.test.tsx) · [Integration](../tests/integration/doctors/doctors.integration.test.ts) · [E2E](../tests/e2e/doctors/doctors.spec.ts) |
| S2.2.7 | Assign services to doctors | As a clinic administrator, I can assign services and doctor-specific price or duration overrides, so that patients see the correct options when booking. | [As-is spec](./specs/2_clinic_configuration/2.2_doctors/2.2.7_assign_services_to_doctors.md) | [Function](../tests/functions/doctors/doctor-actions.test.ts) · [Frontend](../tests/frontend/doctors/doctors-ui.test.tsx) · [Integration](../tests/integration/doctors/doctors.integration.test.ts) |
| S2.2.8 | View doctor plan allowance | As a clinic administrator, I can see doctor usage against my plan allowance, so that I can manage the roster within my subscription. | [As-is spec](./specs/2_clinic_configuration/2.2_doctors/2.2.8_view_doctor_plan_allowance.md) | [Function](../tests/functions/doctors/doctor-actions.test.ts) · [Frontend](../tests/frontend/doctors/doctors-ui.test.tsx) · [Integration](../tests/integration/doctors/doctors.integration.test.ts) |

The doctor page shows active doctor usage against the plan allowance and hides the Add Doctor button when the plan limit is reached (no inline upgrade banner is rendered).

### F2.3 · Services (EM)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S2.3.1 | Create a service | As a clinic administrator, I can create a service with its duration and rate, so that patients can request the care the clinic offers. | [As-is spec](./specs/2_clinic_configuration/2.3_services/2.3.1_create_a_service.md) | [Function](../tests/functions/services/service-actions.test.ts) · [Frontend](../tests/frontend/services/services-ui.test.tsx) · [Integration](../tests/integration/services/services.integration.test.ts) · [E2E](../tests/e2e/services/services.spec.ts) |
| S2.3.2 | List and view services | As a clinic administrator, I can list and view my clinic's services, so that I can manage its booking options. | [As-is spec](./specs/2_clinic_configuration/2.3_services/2.3.2_list_and_view_services.md) | [Function](../tests/functions/services/service-actions.test.ts) · [Frontend](../tests/frontend/services/services-ui.test.tsx) · [Integration](../tests/integration/services/services.integration.test.ts) |
| S2.3.3 | Update a service | As a clinic administrator, I can update a service's details, so that patients see accurate information and pricing. | [As-is spec](./specs/2_clinic_configuration/2.3_services/2.3.3_update_a_service.md) | [Function](../tests/functions/services/service-actions.test.ts) · [Frontend](../tests/frontend/services/services-ui.test.tsx) · [Integration](../tests/integration/services/services.integration.test.ts) · [E2E](../tests/e2e/services/services.spec.ts) |
| S2.3.4 | Activate or deactivate a service | As a clinic administrator, I can change a service's active status, so that only currently offered services are bookable. | [As-is spec](./specs/2_clinic_configuration/2.3_services/2.3.4_activate_or_deactivate_a_service.md) | [Function](../tests/functions/services/service-actions.test.ts) · [Frontend](../tests/frontend/services/services-ui.test.tsx) · [Integration](../tests/integration/services/services.integration.test.ts) |
| S2.3.5 | Delete a service | As a clinic administrator, I can remove a service that is no longer offered, so that it does not appear in the clinic's options. | [As-is spec](./specs/2_clinic_configuration/2.3_services/2.3.5_delete_a_service.md) | [Function](../tests/functions/services/service-actions.test.ts) · [Frontend](../tests/frontend/services/services-ui.test.tsx) · [Integration](../tests/integration/services/services.integration.test.ts) · [E2E](../tests/e2e/services/services.spec.ts) |
| S2.3.6 | Keep service names distinct | As a clinic administrator, I can prevent duplicate service names, so that staff and patients can distinguish the clinic's offerings. | [As-is spec](./specs/2_clinic_configuration/2.3_services/2.3.6_keep_service_names_distinct.md) | [Function](../tests/functions/services/service-actions.test.ts) · [Frontend](../tests/frontend/services/services-ui.test.tsx) · [Integration](../tests/integration/services/services.integration.test.ts) |

## E3 · Clinic Settings
Clinic administrators manage staff access, email templates, clinic-wide details and preferences, and review the clinic's audit log. Email-template editing is separate from the email delivery pipeline: one changes clinic content, the other selects and sends messages.

### F3.1 · Staff management (EM)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S3.1.1 | List and view staff | As a clinic administrator, I can list and view my clinic's staff, so that I can manage who has access. | — | — |
| S3.1.2 | Invite or create a staff account | As a clinic administrator, I can invite or create a staff account, so that a team member can access the clinic workspace. | — | — |
| S3.1.3 | Update staff details | As a clinic administrator, I can update a staff member's name and email, so that their account information stays current. | — | — |
| S3.1.4 | Activate or deactivate staff | As a clinic administrator, I can activate or deactivate a staff account, so that access reflects the person's current role. | — | — |
| S3.1.5 | Delete a staff account | As a clinic administrator, I can remove a staff account that is no longer needed, so that former staff cannot access the workspace. | — | — |
| S3.1.6 | Protect owner and self accounts | As a clinic owner, I can rely on safeguards against removing or deactivating the owner or my own account, so that the clinic retains an administrator and I do not lock myself out. | — | — |

### F3.2 · Clinic email templates (EM)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S3.2.1 | List email templates | As a clinic administrator, I can view the available clinic email templates, so that I know which messages I can customize. | — | — |
| S3.2.2 | Edit an email template | As a clinic administrator, I can edit a template's subject and body using supported variables, so that messages use wording appropriate to my clinic. | — | — |
| S3.2.3 | Preview an email template | As a clinic administrator, I can preview a template with clinic branding, so that I can check how it will look before it is sent. | — | — |
| S3.2.4 | Reset an email template | As a clinic administrator, I can restore a template to its default, so that I can recover from unwanted edits. | — | — |

### F3.3 · Clinic settings (EM)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S3.3.1 | Update clinic branding | As a clinic administrator, I can update the clinic logo and email-header branding, so that the clinic is recognizable in its workspace and messages. | — | — |
| S3.3.2 | Update notification and reminder preferences | As a clinic administrator, I can configure notification preferences and reminder timing, so that messages match the clinic's workflow. | — | — |
| S3.3.3 | Update clinic profile and contact details | As a clinic administrator, I can update the clinic's name and contact details, so that patients and staff can rely on current information. | — | — |

### F3.4 · Audit logs (RA)

Read-only history of every change to clinic data (all staff roles, public visitors, system jobs), written by the `public.audit_logs` triggers. Gated by the `audit_log.view` and `audit_log.export` permissions; the log is append-only, so there is no create, edit or delete.

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S3.4.1 | View the audit log | As a clinic administrator, I can view a read-only history of who changed what in my clinic, so that I can trace every change or new record to the person who made it. | [3.4.1_view_the_audit_log.md](./specs/3_clinic_settings/3.4_audit_logs/3.4.1_view_the_audit_log.md) | — |
| S3.4.2 | Filter the audit log | As a clinic administrator, I can narrow the audit log by date, record type, person and action, so that I can quickly find who made a specific change. | [3.4.2_filter_the_audit_log.md](./specs/3_clinic_settings/3.4_audit_logs/3.4.2_filter_the_audit_log.md) | — |
| S3.4.3 | Export the audit log | As a clinic administrator, I can download the audit entries I am looking at as a CSV file, so that I can keep or share a record of changes outside Medora. | [3.4.3_export_the_audit_log.md](./specs/3_clinic_settings/3.4_audit_logs/3.4.3_export_the_audit_log.md) | — |

### F3.5 · Audit trail recording (TF)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S3.5.1 | Record sign-in email changes | As a clinic owner, I can see who changed a staff member's sign-in email and from what to what, so that a redirected account can always be traced. | [3.5.1_record_sign_in_email_changes.md](./specs/3_clinic_settings/3.5_audit_trail_recording/3.5.1_record_sign_in_email_changes.md) | — |
| S3.5.2 | Identify permission and assignment rows | As a clinic owner reviewing the audit log, I can tell which permission or role assignment each entry is about, so that every change identifies its record. | [3.5.2_identify_permission_and_assignment_rows.md](./specs/3_clinic_settings/3.5_audit_trail_recording/3.5.2_identify_permission_and_assignment_rows.md) | — |
| S3.5.3 | Keep the clinic on cascaded-delete rows | As a clinic owner, I can see every record removed by a delete in my clinic's audit log, so that none silently drops out of my history. | [3.5.3_keep_the_clinic_on_cascaded_delete_rows.md](./specs/3_clinic_settings/3.5_audit_trail_recording/3.5.3_keep_the_clinic_on_cascaded_delete_rows.md) | — |

## E4 · Platform Administration
Platform operators manage clinic accounts and subscription plans across the service.

### F4.1 · Clinics (EM)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S4.1.1 | List and view clinics | As a platform administrator, I can view clinics with their plan, status, and counts, so that I can monitor the customer base. | — | — |
| S4.1.2 | Create a clinic and invite an administrator | As a platform administrator, I can create a clinic and invite its administrator, so that a new customer can begin setup. | [4.1.2_create_a_clinic_and_invite_an_administrator.md](./specs/4_platform_administration/4.1_clinics/4.1.2_create_a_clinic_and_invite_an_administrator.md) | — |
| S4.1.3 | Update a clinic | As a platform administrator, I can update a clinic's platform-managed details, so that its account information remains accurate. | — | — |
| S4.1.4 | Deactivate a clinic | As a platform administrator, I can deactivate a clinic while preserving its records, so that access can be stopped without erasing its history. | — | — |

The existing “delete” operation marks a clinic inactive and preserves history; it is a deactivation, not a data deletion.

### F4.2 · Subscription plans (EM)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S4.2.1 | List and view plans | As a platform administrator, I can list and view subscription plans, so that I can manage the options available to clinics. | — | — |
| S4.2.2 | Create a plan | As a platform administrator, I can create a plan with pricing, limits, and features, so that clinics can be offered the right subscription options. | — | — |
| S4.2.3 | Update a plan | As a platform administrator, I can update a plan's pricing, limits, and features, so that its terms stay current. | — | — |
| S4.2.4 | Delete a plan | As a platform administrator, I can remove a plan that is no longer offered, so that clinics cannot newly select it. | — | — |
| S4.2.5 | View active plans publicly | As a prospective clinic customer, I can view active subscription plans, so that I can compare the available options. | — | — |

### F4.3 · Platform admin clinic access (AC)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S4.3.1 | Enter and exit a clinic workspace | As a platform administrator, I can enter a clinic's workspace with a banner naming it, switch clinics, and exit, so that I can support a clinic without an account in it. | [4.3.1_enter_and_exit_a_clinic_workspace.md](./specs/4_platform_administration/4.3_platform_admin_clinic_access/4.3.1_enter_and_exit_a_clinic_workspace.md) | — |
| S4.3.2 | Configure a clinic in override mode | As a platform administrator in a clinic's workspace, I can view and change that clinic's configuration, scoped to that clinic and audited, so that I can fix setup issues for it. | [4.3.2_configure_a_clinic_in_override_mode.md](./specs/4_platform_administration/4.3_platform_admin_clinic_access/4.3.2_configure_a_clinic_in_override_mode.md) | — |
| S4.3.3 | Keep patient data out of reach | As a clinic's patient, I can rely on platform administrators never seeing my personal or clinical data, so that the clinic stays compliant with RA 10173. | [4.3.3_keep_patient_data_out_of_reach.md](./specs/4_platform_administration/4.3_platform_admin_clinic_access/4.3.3_keep_patient_data_out_of_reach.md) | — |

## E5 · Transactional Email
Personalized message content, queue delivery, and provider setup for transactional email.

### F5.1 · Template selection and rendering (TF)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S5.1.1 | Select an applicable template | As an email recipient, I can receive the clinic's active template when one exists or the global default otherwise, so that the message is relevant and still available when a clinic has no custom template. | — | — |
| S5.1.2 | Render readable and safe email content | As an email recipient, I can receive a message with its subject and body correctly rendered, so that the information is readable and user-provided values are handled safely. | — | — |

Plain-text body generation is retained as a technical acceptance criterion: the current delivery path sends HTML, so it is not a separate recipient-visible story.

### F5.2 · Personalize transactional messages (TF)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S5.2.1 | Include booking details in messages | As a patient, I can receive messages containing the correct appointment details, so that I know which booking the message concerns. | — | — |
| S5.2.2 | Include clinic details in messages | As an email recipient, I can see the relevant clinic information in a message, so that I know which clinic it concerns and how to identify it. | — | — |
| S5.2.3 | Include staff account setup details | As an invited staff member, I can receive the correct account setup or password link, so that I can securely access the clinic workspace. | — | — |

Resolver lookup and explicit-value override are implementation rules covered by these outcomes, not separate stories.

### F5.3 · Queue and deliver messages (TF)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S5.3.1 | Queue transactional email | As the email service, I need triggered messages placed in a queue, so that message delivery can be processed independently of the initiating action. | — | — |
| S5.3.2 | Deliver queued messages | As an email recipient, I can receive queued messages through the configured provider, so that booking and account updates reach me. | — | — |
| S5.3.3 | Recover from delivery failures | As a platform operator, I can rely on transient failures being retried and exhausted messages being marked failed, so that delivery problems can be distinguished and investigated. | — | — |

Batch processing and Gmail delivery belong to S5.3.2; retry and terminal failure state belong to S5.3.3.

### F5.4 · Gmail sender setup (TF)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S5.4.1 | Authorize a Gmail sender | As a platform operator, I can authorize a Gmail sender and get the steps for manual refresh-token configuration, so that the provider can send transactional messages. | — | — |

**Current limitation:** the OAuth callback does not persist the refresh token or establish an app login; the operator must configure `GMAIL_REFRESH_TOKEN` separately. This is a manual setup path, not a complete self-service connection.

## E6 · Auth & Access
People sign in to Medora and access only the clinic or platform resources permitted by their role.

### F6.1 · Credential authentication (TF)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S6.1.1 | Sign in with email and password | As a Medora user, I can sign in with my email and password, so that I can securely access my workspace. | — | — |
| S6.1.2 | Land in the workspace for my role | As a signed-in user, I can be directed to the workspace for my role, so that I can continue with the tasks available to me. | — | — |
| S6.1.3 | Sign out | As a signed-in user, I can sign out, so that my session is not left open on a device I no longer use. | — | — |

### F6.3 · Password lifecycle (TF)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S6.3.1 | Request a password reset | As a user who cannot sign in, I can request a password reset link, so that I can regain access to my account. | — | — |
| S6.3.2 | Set a password from a valid reset link | As a user with a valid reset link, I can set a new password, so that I can sign in again. | — | — |

### F6.4 · Authorization boundaries (AC)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S6.4.1 | Restrict clinic access to the user's clinic | As a clinic user, I can access only my clinic's protected resources, so that another clinic's data remains private. | — | — |
| S6.4.2 | Restrict platform administration to platform admins | As a platform administrator, I can access platform administration only through an authorized account, so that clinic and plan management remains protected. | — | — |

Role checks and current-staff context resolution are acceptance criteria for these boundaries, not independent user stories.

## E7 · Analytics & Dashboard
Clinic staff use operational summaries and trends to understand clinic activity.

### F7.1 · Dashboard overview (RA)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S7.1.1 | View today's appointments and monthly summary | As clinic staff, I can see today's appointment list alongside the monthly appointments summary card, so that I can understand and act on the day's and month's workload. | — | — |
| S7.1.2 | View pending approvals count | As clinic staff, I can see how many bookings await approval across all dates, so that I can prioritize requests. | — | — |
| S7.1.3 | View active doctor count | As clinic staff, I can see how many doctors are active, so that I can understand current staffing capacity. | — | — |
| S7.1.4 | View completed appointments this month | As clinic staff, I can see the number of appointments completed this month, so that I can monitor recent clinic activity. | — | — |
| S7.1.5 | View doctor duty status by branch | As clinic staff, I can see which doctors are on or off duty at each branch, so that I can understand current availability. | — | — |
| S7.1.6 | Permission-aware dashboard workspace | As clinic staff, I see only sidebar modules and dashboard data authorized by my effective clinic permissions, so that restricted workspace information is hidden. | [S7.1.6 permission-aware dashboard](./specs/7_analytics_and_dashboard/7.1_dashboard_overview/7.1.6_permission-aware-dashboard.md) | [Frontend](../tests/frontend/dashboard/sidebar-rbac.test.tsx) · [Function](../tests/functions/dashboard/get-dashboard-data.test.ts) |

The summary card tracks appointments for the current month while the Today's Appointments section displays today's schedule and count.

### F7.2 · Analytics charts (RA)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S7.2.1 | View appointment trends | As clinic staff, I can view appointment trends over time, so that I can understand changes in demand. | — | — |
| S7.2.2 | View booking-status breakdown | As clinic staff, I can view bookings grouped by status, so that I can understand the clinic's appointment pipeline. | — | — |
| S7.2.3 | View branch performance | As clinic staff, I can compare appointment activity by branch, so that I can understand how each location is performing. | — | — |
| S7.2.4 | View popular services | As clinic staff, I can see the top 5 most popular services over the selected reporting window, so that I can understand what patients are requesting. | — | — |

## E8 · Help Center
Users browse in-app help content and find a way to contact support when needed.

### F8.1 · Help browsing (RA)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S8.1.1 | Browse help sections | As a Medora user, I can browse help sections and their topics, so that I can find guidance related to my task. | — | — |
| S8.1.2 | Filter help navigation | As a Medora user, I can filter help section and topic titles, so that I can find relevant navigation links quickly. | — | — |
| S8.1.3 | View a help article | As a Medora user, I can open a help article by its link, so that I can read its guidance. | — | — |
| S8.1.5 | Contact support | As a Medora user, I can open a support email link when self-service help is insufficient, so that I can ask for further assistance. | — | — |

**Search limitation:** the current filter matches section, topic, and child-link titles; it does not search article content. Contact support is a `mailto:` link that opens the user's email client, not an in-app support workflow.
An unknown article slug returns a not-found result as an acceptance case of S8.1.3.

---

## E9 · Role-Based Access Control (RBAC)

Clinic administrators create custom clinic-scoped roles from an extensible, hardcoded object-based CRUD permission registry (`<object>.<action>` strictly scoped to their own `clinic_id`), assign multiple roles to staff members, and enforce union permission checks across all 9 active clinic objects (`branch`, `doctor`, `service`, `booking`, `staff`, `role`, `email_template`, `clinic_settings`, and the read-only `audit_log` enforced by F3.4).

### F9.1 · Roles, permissions & staff assignment (EM, AC)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S9.1.1 | Manage clinic roles | As a clinic admin, I can create, view, update, and delete custom clinic-scoped roles with hardcoded object-based CRUD permissions, so that I can group system permissions logically for my clinic. | [9.1.1_roles_crud.md](./specs/9_rbac/9.1_roles_and_permissions/9.1.1_roles_crud.md) | [Unit](../tests/unit/roles-and-permissions/permissions-registry.test.ts) · [Function](../tests/functions/roles-and-permissions/roles-actions.test.ts) · [Frontend](../tests/frontend/roles-and-permissions/rbac-ui.test.tsx) · [Integration](../tests/integration/roles-and-permissions/rbac-schema.integration.test.ts) · [E2E](../tests/e2e/roles-and-permissions/rbac-management.spec.ts) |
| S9.1.2 | Assign roles to staff | As a clinic admin, I can assign zero, one, or multiple clinic roles to a staff member, so that staff can hold combined responsibilities within my clinic. | [9.1.2_staff_role_assignment.md](./specs/9_rbac/9.1_roles_and_permissions/9.1.2_staff_role_assignment.md) | [Function](../tests/functions/roles-and-permissions/staff-roles-actions.test.ts) · [Frontend](../tests/frontend/roles-and-permissions/rbac-ui.test.tsx) · [Integration](../tests/integration/roles-and-permissions/rbac-schema.integration.test.ts) · [E2E](../tests/e2e/roles-and-permissions/rbac-management.spec.ts) |
| S9.1.3 | Enforce aggregated permissions | As a clinic system, I evaluate a staff member's effective permissions as the unique union across all assigned roles within their clinic, so that branch operations are authorized accurately. | [9.1.3_permission_aggregation_and_branch_guard.md](./specs/9_rbac/9.1_roles_and_permissions/9.1.3_permission_aggregation_and_branch_guard.md) | [Unit](../tests/unit/roles-and-permissions/permissions-registry.test.ts) · [Function](../tests/functions/roles-and-permissions/branch-permission-guard.test.ts) · [Integration](../tests/integration/roles-and-permissions/branch-rbac.integration.test.ts) · [E2E](../tests/e2e/roles-and-permissions/rbac-management.spec.ts) |

### F9.2 · Clinic-wide object enforcement (AC)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S9.2.1 | Enforce doctor & service permissions | As a clinic system, I enforce `doctor.*` and `service.*` RBAC permissions on clinic doctor and service actions, so that staff can only view or modify doctors and services granted by their clinic roles. | [9.2.1_enforce_doctor_and_service_permissions.md](./specs/9_rbac/9.2_clinic_wide_object_enforcement/9.2.1_enforce_doctor_and_service_permissions.md) | [Function](../tests/functions/clinic-wide-object-enforcement/doctor-service-rbac.test.ts) · [Integration](../tests/integration/clinic-wide-object-enforcement/doctor-service-rbac.integration.test.ts) · [E2E](../tests/e2e/clinic-wide-object-enforcement/doctor-service-rbac.spec.ts) |
| S9.2.2 | Enforce booking permissions | As a clinic system, I enforce `booking.*` RBAC permissions on clinic booking management actions, so that staff can only view, create, edit, approve, or decline bookings granted by their clinic roles. | [9.2.2_enforce_booking_permissions.md](./specs/9_rbac/9.2_clinic_wide_object_enforcement/9.2.2_enforce_booking_permissions.md) | [Function](../tests/functions/clinic-wide-object-enforcement/booking-rbac.test.ts) · [Integration](../tests/integration/clinic-wide-object-enforcement/booking-rbac.integration.test.ts) · [E2E](../tests/e2e/clinic-wide-object-enforcement/booking-rbac.spec.ts) |
| S9.2.3 | Enforce settings, staff, role & email template permissions | As a clinic system, I enforce `staff.*`, `role.*`, `email_template.*`, and `clinic_settings.*` permissions across clinic settings modules, so that administrative configuration is protected by RBAC. | [9.2.3_enforce_settings_staff_role_and_email_permissions.md](./specs/9_rbac/9.2_clinic_wide_object_enforcement/9.2.3_enforce_settings_staff_role_and_email_permissions.md) | [Function](../tests/functions/clinic-wide-object-enforcement/settings-rbac.test.ts) · [Integration](../tests/integration/clinic-wide-object-enforcement/settings-rbac.integration.test.ts) · [E2E](../tests/e2e/clinic-wide-object-enforcement/settings-rbac.spec.ts) |

### F9.3 · RBAC & tenancy hardening (AC)

| Story ID | Story | Story statement | Spec | Test evidence |
|---|---|---|---|---|
| S9.3.1 | Only clinic owners manage roles | As a clinic owner, I am the only one who can manage roles and permissions, so that staff can never widen access by editing roles. | [9.3.1_only_owners_manage_roles.md](./specs/9_rbac/9.3_rbac_and_tenancy_hardening/9.3.1_only_owners_manage_roles.md) | — |
| S9.3.2 | Move non-owners off the full-access role | As a clinic owner, I can rely on managers and staff holding only their user type's access, so that the seeded full-access role no longer over-grants. | [9.3.2_move_non_owners_off_the_full_access_role.md](./specs/9_rbac/9.3_rbac_and_tenancy_hardening/9.3.2_move_non_owners_off_the_full_access_role.md) | — |
| S9.3.3 | Database enforces same-clinic links | As a clinic, I can rely on the database refusing to link my records to another clinic's, so that an application bug cannot leak across tenants. | [9.3.3_database_enforces_same_clinic_links.md](./specs/9_rbac/9.3_rbac_and_tenancy_hardening/9.3.3_database_enforces_same_clinic_links.md) | — |
| S9.3.4 | Row-level security as a second layer | As a clinic, I can rely on the database refusing cross-clinic reads made with a user token, so that tenant isolation has a second layer. | [9.3.4_row_level_security_as_a_second_layer.md](./specs/9_rbac/9.3_rbac_and_tenancy_hardening/9.3.4_row_level_security_as_a_second_layer.md) | — |
| S9.3.5 | No implicit platform admin permissions | As a clinic, I can rely on platform admins holding no permissions in my clinic outside the audited override, so that no blanket grant exists. | [9.3.5_no_implicit_platform_admin_permissions.md](./specs/9_rbac/9.3_rbac_and_tenancy_hardening/9.3.5_no_implicit_platform_admin_permissions.md) | — |
| S9.3.6 | Only clinic owners assign roles | As a clinic owner, I am the only one who decides which roles each staff member holds, so that no one else can grant access. | [9.3.6_only_owners_assign_roles.md](./specs/9_rbac/9.3_rbac_and_tenancy_hardening/9.3.6_only_owners_assign_roles.md) | — |
| S9.3.7 | New clinics start with template roles | As a Platform Admin, I can rely on every new clinic starting with Manager and Staff roles copied once from the platform templates, so that clinics never start without working roles. | [9.3.7_new_clinics_start_with_template_roles.md](./specs/9_rbac/9.3_rbac_and_tenancy_hardening/9.3.7_new_clinics_start_with_template_roles.md) | — |

### E11+ forward-compatible RBAC expansion

**Current state (2027-01-01):** `staff.clinic_role` (`owner`, `manager`, `staff`) still drives the owner fast path; custom authorization is driven by `public.staff_roles` and `PERMISSION_REGISTRY`; `lib/auth/role-presets.ts` offers Clinic Manager, Front Desk, and Dentist as optional starter presets.

**Decided redesign (product owner, 2027-01-01; not yet specced or built):**
- Platform admins author role templates (Clinic Admin, Manager, Staff, Doctor), stored as platform-owned `roles` rows with no `clinic_id`; a stored, editable platform admin role can be held by several platform admins and excludes patient-data objects.
- Creating a clinic copies the templates into that clinic's roles once; later template edits never change existing clinic roles. *Brought forward on 2027-01-01 for the Manager and Staff templates: S9.3.7.*
- Clinic Admin is a locked system role (owner = clinic admin) holding every clinic key, including new objects; the last active holder cannot be removed. Only owners/admins may manage roles; no other role may hold `role.*`.
- New users get their user type's default role (staff, manager, doctor), configurable by the clinic admin and adjustable on the create screen. Every doctor record gets a sign-in account with the `doctor` user type, and doctor users see only their own bookings.
- Role presets are retired in favour of the templates; new objects still extend `PERMISSION_REGISTRY`.

---

## Cross-cutting capabilities

- **Data layer:** `lib/supabase/` clients, `lib/db/audited-mutations.ts`, and `supabase/migrations/` are documented within the features that use them.
- **Authorization:** access boundaries are explicitly inventoried in F6.4, while each feature's tests and specs must still verify the relevant protection.

## Retired or moved IDs

These IDs are retained for traceability and must not be reused. Their behavior is either part of a broader user outcome or represented under a more accurate feature.

| Retired ID | Disposition |
|---|---|
| S5.1.3 | HTML-to-text generation is an implementation detail of email rendering, not a separate recipient-visible story. |
| S5.2.4 | The staff password URL is included in S5.2.3 account setup content. |
| S5.2.5 | Explicit-value override is a resolver rule covered by S5.2.1–S5.2.3. |
| S5.3.4 | Gmail provider mechanics are included in S5.3.2 delivery; sender authorization is S5.4.1. |
| S5.3.5 | Terminal failure marking is included in S5.3.3 delivery recovery. |
| S6.2.1–S6.2.2 | Google OAuth here was not app sign-in; Gmail sender authorization is represented by E5/F5.4/S5.4.1. |
| S6.4.3 | Current-staff context resolution is an authorization acceptance criterion under S6.4.1–S6.4.2. |
| S8.1.4 | Unknown-article not-found behavior is an acceptance case of S8.1.3. |
| F6.2 | Retired as an authentication feature: the OAuth routes authorize Gmail sending and are moved conceptually to E5/F5.4. |

## Summary

| Epic | Archetypes | Features | Active stories | Retired story IDs | Specced | Test evidence |
|---|---|---:|---:|---:|---:|---|
| E1 Bookings & Appointments | TF, EM | 3 | 12 | 0 | 12 | 12 stories (function/frontend/E2E) |
| E2 Clinic Configuration | EM | 3 | 20 | 0 | 20 | 6 F2.1 + 8 F2.2 + 6 F2.3 stories (function/frontend/integration/E2E passing) |
| E3 Clinic Settings | EM, RA, TF | 5 | 19 | 0 | 6 | 0 |
| E4 Platform Administration | EM, AC | 3 | 12 | 0 | 4 | 0 |
| E5 Transactional Email | TF | 4 | 9 | 5 | 0 | 0 |
| E6 Auth & Access | TF, AC | 3 | 7 | 3 | 0 | 0 |
| E7 Analytics & Dashboard | RA | 2 | 10 | 0 | 1 | 1 story (`S7.1.6` frontend/function) |
| E8 Help Center | RA | 1 | 4 | 1 | 0 | 0 |
| E9 Role-Based Access Control (RBAC) | EM, AC | 3 | 13 | 0 | 13 | 6 stories (unit/function/frontend/integration/E2E) |
| **Total** | — | **24** | **93** | **9** | **42** | **12 E1 + 6 F2.1 + 8 F2.2 + 6 F2.3 + 1 E7 + 6 E9 stories covered** |

## How to use this inventory

1. Every active story is one candidate spec; keep the inventory's story statement and the spec's scope aligned.
2. Use the story's `S#` ID in its spec and follow the canonical location `docs/specs/{epic_number}_{epic_name}/{feature_number}_{feature_name}/{story_number}_{story_name}.md`.
3. Use acceptance criteria for implementation details, guards, edge cases, and side effects that do not represent independent user outcomes.
4. Update a story's spec/test evidence only when the corresponding artifact exists; do not mark a whole feature covered by a partial test.
5. Review this inventory when product behavior changes. Retire or merge IDs with a tombstone; never reuse an ID.
