# Feature spec catalog

Living index for both V-Model loops: [workable_implementation.md](../agentic_workflows/workable_implementation.md) (forward) and [retrofit_existing_features.md](../agentic_workflows/retrofit_existing_features.md) (retrofit).

Status values — **Spec**: Undocumented / As-is specced / Forward specced (mapping the spec frontmatter `status: draft | as-is | forward`). **Tests**: None / Characterized / Covered. **Verified**: — / Yes.

| Feature | Spec | Tests | Verified | Notes |
|---|---|---|---|---|
| Bookings (public booking, staff management, patient response) | As-is specced (12 stories, F1.1–F1.3) | Partial (function/frontend characterization and 6 E2E cases; database cases require isolated Supabase configuration) | — | [F1.1 public booking (5 stories)](../FEATURE_INVENTORY.md#f11--public-online-booking-tf) · [F1.2 staff management (5 stories)](../FEATURE_INVENTORY.md#f12--staff-booking-management-em) · [F1.3 patient response (2 stories)](../FEATURE_INVENTORY.md#f13--patient-response-to-an-updated-booking-tf) |
| Transactional email | Undocumented | None | — | Template rendering, queued delivery, and Gmail sender setup (includes Google OAuth routes `F5.4`); isolate external side effects with `EMAIL_TRANSPORT=sink` |
| Auth | Undocumented | None | — | Credential authentication, password lifecycle, and authorization boundaries (`F6.1`, `F6.3`, `F6.4`; `F6.2` retired) |
| Settings (staff, email templates) | Undocumented | None | — | |
| Platform admin (clinics, subscription plans) | Undocumented | None | — | |
| Branches / doctors / services (clinic CRUD) | Undocumented | None | — | |
| Dashboard | Undocumented | None | — | Mostly read surface |
| Help center | Undocumented | None | — | Mostly content |

Update a row when a loop phase completes for that feature. Spec files follow `docs/specs/{epic_number}_{epic_name}/{feature_number}_{feature_name}/{story_number}_{story_name}.md`.
