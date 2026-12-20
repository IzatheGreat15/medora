# Retroactive specs and tests for existing features

> **Layer:** Statute (prefix `R`). Governed by [GOVERNANCE.md](./GOVERNANCE.md); indexed in [INDEX.md](./INDEX.md). Amendments follow `G5–G9`.

## Purpose

The companion guide, [workable_implementation.md](./workable_implementation.md), defines the forward loop: new or changed behavior, with failing tests written before implementation. Medora already has implemented features with no specs and no tests, so it needs the reverse pass first: document what the code *currently does*, then pin that behavior with tests.

This file defines only the deltas. The two plans share the same four agents, the same epic/feature/story spec layout defined in `spec_format.md`, the same `tools` boundaries, and the same handoff mechanics with `send: false` human gates — see sections 4 and 5 of the forward guide. Any path-scoped instructions are optional exceptions shared by both loops. Do not duplicate those definitions here; if they change, change them there.

## How the retrofit loop differs

| Aspect | Forward loop | Retrofit loop |
|---|---|---|
| Spec | To-be behavior, written before code | As-is behavior, reverse-engineered from code |
| Tests | Failing first (red), then implementation | Characterization tests that pin current behavior — expected **green** |
| Coder | Implements the change | Not used; retrofit never changes production code |
| Success | New behavior works, no regressions | Spec matches code, tests pass, zero production diff |

A red test in the retrofit loop means one of two things: the test harness is broken, or the code behaves differently from the approved as-is spec. Both stop the loop for human triage — neither is fixed silently.

## Feature inventory

Grounded in the current checkout (2026-11-30). Feature boundaries are identified by their source paths; path-scoped instructions are not required for every feature.

| Priority | Feature | Key paths |
|---|---|---|
| 1 | Bookings (staff management + public online booking) | `app/(dashboard)/bookings/`, `app/bookings/`, `app/book-an-appointment/`, `components/booking/`, `components/bookings/`, `lib/booking/` |
| 2 | Transactional email | `lib/email/`, `app/api/cron/process-emails/`, `app/api/test-email/`, `app/api/auth/google/` |
| 3 | Auth | `app/(auth)/`, `app/actions/auth.ts`, `lib/auth/`, `app/api/auth/google/` |
| 4 | Settings (staff, email templates) | `app/(dashboard)/settings/`, `components/settings/` |
| 5 | Platform admin (clinics, subscription plans) | `app/(admin)/`, `app/api/admin/`, `app/api/subscription-plans/`, `components/admin/` |
| 6 | Branches, doctors, services (clinic CRUD) | `app/(dashboard)/branches/`, `app/(dashboard)/doctors/`, `app/(dashboard)/services/`, `components/doctor/` |
| 7 | Dashboard | `app/(dashboard)/dashboard/`, `components/dashboard/`, `lib/dashboard/` |
| 8 | Help center | `app/help/`, `components/help/`, `lib/help/` |
| — | Cross-cutting data layer (not a standalone feature; documented as part of each feature that uses it) | `lib/supabase/`, `lib/db/audited-mutations.ts`, `supabase/migrations/` |

Priority rationale: user-facing writes and external side effects first (bookings create data and trigger emails; the email pipeline has cron-driven external delivery; auth gates everything). Mostly-read surfaces (dashboard, help) come last.

## Prerequisites

Step 1 of the forward guide (the testing foundation) is a hard prerequisite, including its decisions on how tests isolate Supabase and email delivery. Characterization tests for server actions, route handlers, and the email queue use the configured runners and isolation rules in [testing_strategy.md](./testing_strategy.md). API/E2E execution still requires the isolated test environment. Create a path-scoped instruction only if a feature has additional rules that are not suitable for the shared guidance.

## The retrofit loop, per feature

Run one feature at a time. The chain is Architect → Test Author → Verifier; Coder is skipped.

1. **Architect (retrofit mode).** Using `docs/FEATURE_INVENTORY.md` for structure, write **one story spec per story** at `docs/specs/{epic_number}_{epic_name}/{feature_number}_{feature_name}/{story_number}_{story_name}.md` with `status: as-is` and the `story:` frontmatter set to the inventory ID. Read the feature's paths. Document observable behavior, data touched, external calls, edge cases, and unresolved intent. Cite the source of every behavior claim. Section 4 contains the high-level test approach and link to the mirrored Test Design path.
2. **Gate 1 — human triages the story spec.** Confirm the Architect completed the tiered pre-Gate-1 review ([O13](./orchestration.md#upstream-vs-downstream-review-tiering-o13)) (1 combined `Neon (High)` read-only reviewer for substantive specs, or inline self-check for minor clarifications/typos) and resolved Critical/High findings. For each place where current behavior differs from intended behavior, decide explicitly: code bug (schedule a forward-loop change, do not fix it here) or spec error (send back to Architect). Approve only when the spec is an accurate record of what the code does.
3. **Test Author (design stage).** Create detailed characterization cases in the linked `docs/test_designs/` companion. Map every `B` to one or more `T` cases or an explicit exclusion with a human approver. Complete the tiered pre-Gate-2 review ([O13](./orchestration.md#upstream-vs-downstream-review-tiering-o13)) (1 combined `Neon (Medium)` read-only reviewer covering SDET + UX plus `pnpm test:design` for substantive Test Designs, or inline self-check for minor fixes) and resolve Critical/High findings. Leave `review_status: draft`; do not write test code yet.
4. **Gate 2 — approve the Test Design.** Review the specialist review summary alongside setup, actions, assertions, coverage, isolation, test types, and E2E/API prerequisites. Check applicable new or materially revised E2E cases against [T1–T10](./testing_strategy.md#e2e-journey-design) (`T4` retired). Approve by changing `review_status` to `approved`.
5. **Test Author (implementation stage).** Write characterization tests from the approved companion. They are expected to **pass**. Use `<story-id>:<T-id>` in test titles and mark implemented cases in the companion. Any failure stops the loop: reconcile with the spec before proceeding.
6. **Gate 3 — approve the tests.** Confirm they are green and pin behavior (assert outputs, UI interactions, state changes, and side effects—not just that rendering does not throw). Confirm `pnpm test:design` passes.
7. **Verifier.** Run the feature's focused tests, configured regression scope, `pnpm test:design`, and applicable lint/build checks. Confirm no production file changed. Produce the conformance report.
8. **Gate 4 — approve the report**, then mark the feature verified in the catalog.

## Keeping the two loops seamless

- **Same agent files.** Mode is carried by the prompt and handoff label, not by duplicate agents. An agent file can hold two handoff entries side by side, for example `Write Failing Tests` (forward) and `Write Characterization Tests` (retrofit), both with `send: false`.
- **Same artifact pair.** Retrofit specs carry `status: as-is`; forward specs carry `status: forward`. Both link a Test Author-owned companion at the mirrored path under `docs/test_designs/`. A source-contract fingerprint makes a changed spec invalidate its approved companion until the Test Author updates it and the human reapproves it.
- **Same optional exceptions.** If a path-scoped instruction exists, both loops inherit it. Do not repeat the testing strategy there; characterization tests use the same type-specific directories as forward tests.
- **One catalog.** [docs/specs/README.md](../specs/README.md) is the living index: one row per feature with spec and test status. The forward pilot and this retrofit pilot both start with bookings, so the catalog converges on a single example instead of two.

## Acceptance checklist

- [ ] The testing foundation from the forward guide exists and can isolate Supabase and email.
- [ ] The inventory table above was reviewed and reprioritized by the team.
- [ ] Each booking story spec was approved at Gate 1 with per-behavior file citations and a high-level test approach.
- [ ] Each linked Test Design was approved at Gate 2 with every behavior covered or an explicit approved exclusion.
- [ ] Characterization tests are green, carry their `S#:T#` markers, and match the approved Test Design; zero production changes.
- [ ] `pnpm test:design` passes before the Verifier's report.
- [ ] The Verifier's report confirms test, regression, design-consistency, and lint/build results plus a clean production diff.
- [ ] `docs/specs/README.md` catalog updated.
- [ ] Seamlessness proven once: a forward change to bookings started by editing the retrofitted spec, then followed the forward loop.

## Verified behavior and references

The feature inventory and path groupings were checked against this checkout on 2026-11-30. Agent mechanics (custom agents in `.github/agents/`, `tools` boundaries, `handoffs` with `send: false`, Local-harness limitation) are documented and cited in [workable_implementation.md](./workable_implementation.md#verified-behavior-and-references). The loop design, priorities, gates, and catalog are recommendations for this repository, not platform guarantees.
