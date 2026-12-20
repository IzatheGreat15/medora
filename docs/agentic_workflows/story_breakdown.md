# Story breakdown guide

> **Layer:** Statute (prefix `SB`). Governed by [GOVERNANCE.md](./GOVERNANCE.md); indexed in [INDEX.md](./INDEX.md). Amendments follow `G5–G9`. Canonical owner of story breakdown rules and the feature-archetype taxonomy (`G14`). (Prefix `SB`, not `B`, to stay distinct from the spec Behavior `B#` namespace per G11.)

Defines how to break a feature into stories that are small enough to spec, test, and review. Goal: no story too big to read at a glance or to pin with a handful of behaviors.

## The problem (SB1)

- **SB1** A story is too big when it bundles several independently-testable behaviors or several user operations. Big stories make specs unreadable and coverage hard to trace. Break stories until each is a single, focused capability.

## Feature archetypes (SB2)

- **SB2** Classify each feature into one archetype before breaking it down. The archetype picks the story-spine (the default story types to consider). A feature declares only the story types that genuinely exist — never manufacture a story to fill a type.

| Archetype | Hallmark | Examples in Medora |
|---|---|---|
| **Entity-management** | Administers records (CRUD) + guarded state transitions | Branches, Doctors, Services, Staff, Clinics, Plans, Bookings |
| **Transactional flow** | A user completes a task through steps; side effects | Public booking request, Auth (login/OAuth/reset) |
| **Read / analytics / content** | Surfaces data; mostly read + search/filter | Dashboard, Help center |
| **Access control** | Defines which actors may access which tenant, resource, or operation | Clinic-user and platform-admin boundaries |

## Story-spine per archetype (SB3–SB5, SB12)

- **SB3 — Entity-management spine.** Break by operation. Consider each of these as a candidate story; keep only those that exist:
  - **Create** — add a record (validation, uniqueness, defaults).
  - **Search / Filter / Read** — list, search, filter, and view a single record. Split Read (single view) from Search/Filter (list) if both are non-trivial.
  - **Update** — edit fields (validation, scoped to owner/clinic).
  - **Delete** — remove (guards, e.g., owner/self-protection, referential constraints).
  - **Approvals / state transitions** — any guarded status change (approve, decline, activate, deactivate). **This is distinct from Update**: a transition changes lifecycle state and often carries side effects (e.g., email), not just field edits. Give each distinct transition its own story when it has its own rules/side effects.
- **SB4 — Transactional-flow spine.** Break by step + the committing action + its side effects:
  - One story per **meaningful step** (e.g., choose branch, choose service, pick slot) when the step has its own rules.
  - One story for the **commit** (submit/create request) — validation + persistence.
  - One story per **distinct side effect** (email sent / not sent, record flagged, queue enqueued).
  - One story per **guard/edge rule** that stands alone (e.g., slot-overlap prevention, past-date rejection) when it isn't obviously part of the commit.
- **SB5 — Read / analytics / content spine.** Break by distinct question answered:
  - One story per **metric/KPI or chart** (today's count, trends, breakdown).
  - One story for **search/filter** if present.
  - One story for **individual view** (article by slug) and **not-found/empty** behavior.
- **SB12 — Access-control spine.** Break by meaningful actor/resource boundary (e.g., clinic staff access only their clinic; platform admins access platform administration). Keep identity/context resolution, role checks, and denial mechanics as acceptance criteria of those stories, not standalone implementation stories.

## Sizing rules (SB6–SB8)

- **SB6** One story ≈ one primary behavior cluster, expressible as ~3–10 spec behaviors (`B#` rows). If a draft story needs more than ~10 behaviors, split it.
- **SB7** A story is independently testable: its behaviors map to tests that can run without depending on another story's setup beyond shared fixtures.
- **SB8** Side effects (email, queue, external calls) get their own story or an explicit behavior — never buried inside a CRUD story.

## Story statement (SB11)

- **SB11** Every active inventory story has a concise user-story statement: **“As a `<persona>`, I can `<capability>`, so that `<outcome>`.”** Name the affected persona rather than using a generic “user.” For genuinely background behavior with no human actor, use “As the system, I need…” only when it describes an externally meaningful operational outcome. If no actor, capability, and outcome can be stated honestly, record the behavior as an acceptance criterion or technical requirement, not a standalone user story.

## Traceability (SB9)

- **SB9** Story IDs come from the inventory (`S<epic>.<feature>.<n>`). In a spec, stories become the Requirements rows (`R#`) and link to the inventory ID; the inventory's Story cell links to the spec. Retired IDs remain documented tombstones and must never be reused. Keep inventory IDs (`E/F/S`), spec IDs (`R/B/T/V`), and governance IDs (`G/W/R/S/T/O/SB`) distinct (GOVERNANCE G11).

## Anti-patterns (SB10)

- **SB10** Do not: (a) force CRUD types onto flow/analytics features; (b) create empty placeholder stories to complete a spine; (c) collapse a guarded state transition into a generic "Update"; (d) leave a story so large it can't be reviewed at Gate 1 in one reading.
