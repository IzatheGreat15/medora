# Spec format (canonical)

> **Layer:** Statute (prefix `S`). Governed by [GOVERNANCE.md](./GOVERNANCE.md); indexed in [INDEX.md](./INDEX.md). Canonical owner of story-spec status, `R/B/T/V` traceability, and behavior-to-test coverage (`G14`).

The story spec is the behavior contract. A linked Test Design companion, owned by the Test Author, expands the general test plan into reviewable test cases. Together they provide traceability from requirement → behavior → test design → test code → verification without duplicating behavior statements.

## Design goals

1. **One story spec per story.** Each story spec documents exactly one story from [FEATURE_INVENTORY.md](../FEATURE_INVENTORY.md). A separate Test Design companion holds detailed test cases; it does not duplicate requirements or behavior.
2. **Clear ownership.** The Architect owns requirements and behavior (`R`/`B`) and proposes the high-level test approach. The Test Author owns detailed cases (`T`) and test code. The Verifier owns results (`V`).
3. **Traceable and drift-aware.** Stable IDs connect each detailed test to behavior and code. A generated fingerprint over the story spec's Requirements, Behavior, and Test plan sections makes the companion stale when its source contract changes.
4. **Two modes, one format.** Retrofit documents existing behavior and produces passing characterization tests; forward specs describe approved target behavior and produce failing tests before implementation.
5. **Gate-friendly.** Each human gate has a specific artifact and approval state.

## Traceability model

| ID | Prefix | Owned by | Canonical location |
|---|---|---|---|
| Requirement | `R<n>` | Architect | Story spec |
| Behavior statement | `B<n>` | Architect | Story spec |
| Test case | `T<n>` | Test Author | Test Design companion and test title |
| Verification | `V<n>` | Verifier | Story spec |

Test IDs are scoped to a story. A code test title must include the full story and test ID plus its polarity tag (`[OK]`, `[NG]`, or `[OK-RECOVERY]`), for example `S1.2.2:T1 [NG] — malformed booking ID is rejected`. Each `T` maps to one or more `B` IDs of the **same** polarity; each `B` maps to at least one `T` or an explicit, human-approved test exclusion. For cross-story E2E journeys, follow single-owner traceability rule [T7](./testing_strategy.md#e2e-journey-design) (`T4` is retired); rule-level `T` IDs and story-scoped test IDs are distinct (`G11`).

## Coverage and freshness rules

- Every behavior (`B`) must be covered by at least one active detailed test case (`T`, not `retired`) or listed in the companion's **Explicitly untested behaviors** table with a reason and human approver. A Test Design with exclusions must be human-approved before the checker accepts it.
- Every active test case maps to one or more existing `B` IDs of the **same polarity** (`OK`, `NG`, or `OK-RECOVERY`). A single `T` case may cover tightly coupled behaviors of the same polarity, but MUST NEVER mix `OK` and `NG` assertions inside one `T` ID (`T5`).
- A Test Design companion records `review_status: draft | approved`. The Test Author leaves it `draft`; only the human reviewer changes it to `approved`. Marking any case `Status: implemented` requires `review_status: approved`.
- `contract_hash` is generated from the source story spec's Requirements, Behavior, and Test plan sections. Run `pnpm test:design:stamp` after updating the companion. If the source contract changed since approval, stamping updates the hash and resets the companion to `draft`.
- `pnpm test:design` verifies story/spec links, story IDs, `paths` existence, hash freshness, test ID uniqueness, valid behavior references, complete behavior coverage or human-approved exclusions, `review_status: approved` for implemented cases, and AST-verified `<story-id>:<T-id>` + polarity markers in the matching test directory.
- A matching hash only confirms the companion was stamped against the current source text; it does **not** prove review, approval, or semantic test quality. Humans and the Verifier must review companion changes, including changes made without changing the source contract.

## Story spec template

```markdown
---
title: <Story title>
feature: <feature-slug>
story: S<epic>.<feature>.<n>
status: as-is | forward | draft
created: YYYY-MM-DD
updated: YYYY-MM-DD
paths: [list, of, source, paths]
---

# <Story title> (`S<epic>.<feature>.<n>`)

## 1. Overview
One short paragraph: the single capability this story delivers and who uses it.

## 2. Requirements
| ID | Requirement | Source |
|----|-------------|--------|
| R1 | … | (forward: stakeholder/request) · (retrofit: `path/to/file.ts`) |

## 3. Behavior
| ID | Behavior statement | Maps to | Source / notes |
|----|--------------------|---------|----------------|
| B1 | When X, the system does Y | R1 | retrofit: `file.ts:fn` · forward: proposed |

## 4. Test plan
High-level coverage approach: test layers that apply and why. Do not enumerate `T` cases here.
Detailed cases: [Test Design](../../../test_designs/<epic>/<feature>/<story>.md).

## 5. Risks & edge cases
- …

## 6. Open questions
- [ ] … (retrofit: intent unclear; forward: needs a decision)

## 7. Verification
| ID | Date | Scope | Result | By |
|----|------|-------|--------|----|
| V1 | YYYY-MM-DD | Test Design T1–T3, lint, build | PASS/FAIL/BLOCKED | verifier |

## 8. Story flow diagrams
Screen Transition Diagram and Sequence Diagram, per [S1](../../../agentic_workflows/spec_format.md#mermaid-diagram-pilot).
```

## Test Design companion template

Mirror the story spec's directory and filename under `docs/test_designs/`. The `source_spec` path is relative to the companion file.

````markdown
---
title: <Story title> — Test Design
feature: <feature-slug>
story: S<epic>.<feature>.<n>
source_spec: ../../../specs/<epic>/<feature>/<story>.md
contract_hash: <generated by pnpm test:design:stamp>
review_status: draft
created: YYYY-MM-DD
updated: YYYY-MM-DD
---

# Test Design: <Story title> (`S<epic>.<feature>.<n>`)

## Scope and isolation
Explain the layers in scope, excluded layers, fixtures, and external-service doubles.

## Test cases
| T ID | Layer | Polarity | Covers | Scenario / Input | Expected Oracle | Status |
|------|-------|----------|--------|------------------|-----------------|--------|
| T1 | unit | OK | B1 | … | … | planned |

## Detailed case walkthroughs (E2E and multi-step API/integration only)
### T<n> — <case name>
**Tools**

- …

**Prerequisites**

- …

**Test data**

| data_name | data_type | sample_data | data_count | data_source |
|-----------|-----------|-------------|------------|-------------|
| … | … | … | … | … |

**Pseudocode**

1. …
2. …

```mermaid
flowchart LR
    A[Setup] --> B[Action] --> C[Assert outcome]
```

## Explicitly untested behaviors
| Behavior | Reason | Human approver |
|----------|--------|----------------|
| None | — | — |
````

Canonical column values: `Layer` is `unit | function | frontend | integration | api | e2e`; `Polarity` is `OK | NG | OK-RECOVERY` (or `—` when `Status` is `retired`); `Status` is `planned | implemented | retired` (`retired` rows are tombstones preserving unused IDs and do not count toward behavior coverage). When `Status` is `implemented`, `review_status` must be `approved`, the test title includes exactly one `<story-id>:<T-id>` marker and matching `[OK]`/`[NG]`/`[OK-RECOVERY]` tag, and the file lives under the matching `tests/<dir>/<feature>/` directory.

## Detailed test walkthroughs

- **S2** Detailed walkthroughs (Tools, Prerequisites, 5-column Test data table, numbered Pseudocode, and one validated Mermaid flowchart) are required **only** for `e2e` cases and multi-step `api`/`integration` state-machine cases. `unit`, `function`, and `frontend` cases use the compact 7-column `## Test cases` table (plus optional compact `it.each` input sub-tables) and do **not** require per-case walkthroughs or Mermaid flowcharts. State counts with their units or variants and identify synthetic fixtures, mocks, or isolated seeds; never use production data or secrets. Distinguish planned design targets from narrower existing assertions, never leave a `(planned)` suffix on a walkthrough heading once `Status` is `implemented`, and validate required flowcharts with a Mermaid parser. Material edits to a companion remain `draft` for human review, even if the contract hash is unchanged.

## Archetype-driven test pillars

- **S3** Tailor required test pillars to the feature's [SB2 archetype](./story_breakdown.md#feature-archetypes-sb2) rather than forcing CRUD checklists onto every story:
  - **Entity-management (`EM`):** CRUD persistence (`T8`), field validation/normalization (`unit`/`function`), interactive form/modal states (`frontend`), guarded state transitions, and mandatory `NG-Auth`/`NG-Tenant` boundary checks.
  - **Transactional flow (`TF`):** Step-by-step UI gating (`frontend`), server revalidation/conflict/idempotency (`function`/`integration`), external side-effect isolation (`EMAIL_TRANSPORT=sink`), and ~1 canonical `E2E [OK]` + critical `E2E [NG]` journeys (`T6`).
  - **Read / analytics / content (`RA`):** Query scoping/aggregation/filtering (`unit`/`function`), empty/loading/error/search UI states (`frontend`), and not-found/access boundaries — do **not** invent Create/Update/Delete cases.
  - **Access control (`AC`):** Explicit `OK` role/tenant grant and `NG-Auth`/`NG-Tenant` denial across Server Actions, Route Handlers, and protected routes (`function`/`integration`/`api`/`e2e`).

## How each loop uses the artifacts

- **Forward.** Architect authors the story spec and high-level test approach. After Gate 1, Test Author creates the companion and leaves it `draft`. The human reviews and approves it at Gate 2. Test Author then writes tests; Gate 3 checks test IDs and the red result before Coder starts.
- **Retrofit.** Architect documents current behavior with source citations. After Gate 1, Test Author designs characterization tests; the human approves the companion at Gate 2. Test Author implements them green; Gate 3 reviews coverage and zero production diff. Coder is skipped.
- **Change to a specced story.** Update the story spec first. The fingerprint check detects the changed contract; Test Author updates the companion and obtains fresh approval before tests or implementation proceed.
- **Spec-per-story scope.** If a change spans several stories, update one story spec and companion per affected story; do not merge them.

## Gate mapping

| Gate | Reviewer reads | Approves when |
|------|----------------|---------------|
| 1 — story contract | Story spec Sections 1–3, 5–6, and applicable Section 8 | Behaviors are accurate (retrofit) or desired (forward); claims are sourced; diagrams reflect the story flow |
| 2 — test design | Story spec Section 4 and linked companion | Every behavior is covered or explicitly excluded; cases are atomic (`OK`/`NG` never mixed), walkthroughs satisfy amended [S2](#detailed-test-walkthroughs), pillars match [S3](#archetype-driven-test-pillars), and applicable E2E/CRUD cases satisfy [T1–T10](./testing_strategy.md#e2e-journey-design) (`T4` retired) |
| 3 — tests | Companion and test files | IDs match, assertions prove behavior, and tests are green (retrofit) or fail for the right reason (forward) |
| 4 — implementation (forward only) | Production diff vs story spec and tests | Smallest change; tests untouched |
| 5 — verification | Story spec Section 7, companion, test results | Commands, outcomes, coverage, and scope are reported |

## Naming and conventions

- Story specs use `docs/specs/{epic_number}_{epic_name}/{feature_number}_{feature_name}/{story_number}_{story_name}.md`.
- Test Design companions use the same path below `docs/test_designs/`.
- The story filename, frontmatter ID, source link, and inventory ID must agree. IDs are never reused; removed behaviors remain tombstones.
- The story spec's Section 4 contains the general plan and companion link; detailed `T` cases live only in the companion.
- `paths` records affected source paths. Scoped instructions are optional and contain only rules not already defined by shared guidance or statutes.
- Test files live by type under `tests/<type>/<feature>/`; types, runners, and commands are defined in [testing_strategy.md](./testing_strategy.md).
- Catalog status is kept in [docs/specs/README.md](../specs/README.md); the story spec's canonical `status` values are `as-is | forward | draft`.

## Mermaid diagram pilot

- **S1** Add story-flow diagrams to newly authored story specs and maintain them in the existing Epic 1 specs under [Bookings and appointments](../specs/1_bookings_appointments/). Do not require a wholesale retrofit of other existing specs. Add a separate section outside the fingerprinted Requirements, Behavior, and Test plan sections with:
  1. **Screen Transition Diagram:** Show the pages or distinct screens traversed to reach the story goal, with arrows labeled by the user's navigation actions. Start at Guest Landing when a viable button-navigation path to the destination exists. Otherwise show and explain the actual entry point; do not invent a path. Identify wizard steps sharing a route as screens, not separate pages.
  2. **Sequence Diagram:** Use Mermaid `sequenceDiagram` to show the actor and relevant system participants as lifelines, with named messages in chronological order, responses, and important conditional paths. Include story-relevant module and function names where useful. Follow the [Mermaid sequence syntax](https://mermaid.js.org/syntax/sequenceDiagram) and [Microsoft's UML sequence-diagram guidance](https://support.microsoft.com/en-us/visio/create-a-uml-sequence-diagram).

  Keep both diagrams focused on the story and consistent with its behavior contract. Link to relevant source files for as-is flows and label proposed elements for forward flows.

## Amendment record — 2026-12-15 (7-column table, amended S2, new S3)

- **Rules affected:** Amended `S2`, added `S3`, updated companion `## Test cases` schema and Gate 2 mapping; coordinated with `T1`, retired `T4`, and new `T5–T9` in [testing_strategy.md](./testing_strategy.md) under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Remove per-case Mermaid/walkthrough bloat on `unit`/`function`/`frontend` cases that incentivized OK+NG bundling, enforce explicit `Layer`/`Polarity`/`Status` (including `retired` tombstones), require `review_status: approved` for `implemented` cases, and align test pillars with `SB2` archetypes.
- **Impact:** All Test Design companions use the 7-column schema; `scripts/check-test-designs.mjs` validates the new schema and AST markers; Test Author and Verifier agents reference amended `S2`, `S3`, and `T1–T9`.
- **Consistency check:** PASS: amended `S2`, `S3`, 7-column `## Test cases` schema, and Gate 2 mapping align with `T1`, retired `T4`, and `T5–T9` in [testing_strategy.md](./testing_strategy.md), `G1/G4/G8/G11` in [GOVERNANCE.md](./GOVERNANCE.md), `O11` in [orchestration.md](./orchestration.md), `scripts/check-test-designs.mjs`, and `AGENTS.md`; relative links, heading fragments, and canonical status/layer vocabularies resolve cleanly.

## Amendment record — 2026-12-03 (test walkthroughs)

- **Rules affected:** New `S2`; [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** The human accepted the Feature 1.1 pilot and requested this format for future and existing Test Designs.
- **Impact:** The companion template, Gate 2, Test Author and Verifier guidance require per-case walkthroughs. Existing companions are enriched and left draft; story contracts, hashes and human approval gates remain unchanged. The existing checker does not verify walkthrough content or Mermaid syntax.
- **Consistency check:** PASS: local links and fragments in the affected files, new rule references, review statuses, test types, and Test Author/Verifier alignment were checked; `pnpm test:design` passed. A Mermaid parser validated all 90 case flowcharts. The session-only parser install warned that Node 20 is below its declared Node 22.12 minimum.

## Amendment record — 2026-12-03 (future story specs)

- **Rules affected:** `S1`; [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** The human reviewer approved the Epic 1 diagrams and requested the format for future story specs.
- **Impact:** The story template, Gate 1 review, and Architect instruction include both diagrams for newly authored specs. Other existing specs are not retrofitted wholesale; test-design fingerprints and human gates remain unchanged.
- **Consistency check:** PASS: governed links and heading fragments, rule references, story/review statuses, and Architect guidance checked; `pnpm test:design` passed.

## Amendment record — 2026-12-02 (Epic 1 rollout)

- **Rules affected:** `S1` and [O5–O8](./orchestration.md#design-spec-fan-out-architect-o4o6), under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Apply the reviewed diagram pilot across Epic 1 with parallel story edits and source verification, as requested.
- **Impact:** Epic 1 story records and the Architect instruction follow `S1`; the orchestration statute permits this rollout's isolated story edits without changing human gates or test contracts. Other epics remain outside the rollout.
- **Consistency check:** PASS: governed links and fragments, rule references, canonical statuses, and the Architect/orchestration references were checked; `pnpm test:design` passed and all 24 Epic 1 Mermaid blocks parsed. Eleven isolated story editors and twelve read-only source reviewers contributed; the Epic 1 diagrams were approved by the human reviewer on 2026-12-03.

## Amendment record — 2026-12-02 (diagram revision)

- **Rules affected:** `S1`; [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Replace the pilot's module/function flowcharts with the requested screen transition and sequence diagrams.
- **Impact:** The existing Architect instruction continues to reference `S1`; only the pilot story diagrams change. Existing section numbers, behavior contracts, and Test Design freshness rules remain unchanged.
- **Consistency check:** PASS: local link targets and Markdown fragments resolve; rule references and canonical story/review statuses were checked; the Architect instruction still references `S1` and existing test-type rules are unchanged. `pnpm test:design` passed. Diagram types and sequence fragments were checked, but Mermaid rendering was not validated with a parser (none installed).

## Amendment record — 2026-12-02

- **Rules affected:** New `S1`; [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Trial module- and function-level flow diagrams before deciding on wider adoption.
- **Impact:** The Architect instruction references `S1`; only the S1.1.1 story record gains diagrams. Existing section numbers, behavior contracts, and Test Design freshness rules remain unchanged.
- **Consistency check:** PASS: relative link targets and Markdown heading fragments resolve; rule references and canonical story/review statuses were checked; the Architect instruction matches `S1` and existing section and test-type rules are unchanged. `pnpm test:design` passed. Mermaid rendering was not validated with a parser (none installed).

## Amendment record — 2026-11-30

- **Rules affected:** `G7`, `G13`, and `G14`.
- **Reason:** Separate high-level behavior planning from detailed Test Author-owned cases while making drift detectable.
- **Impact:** `testing_strategy.md`, both workflow guides, the Test Author and Verifier agents, story specs, and the test-design consistency command must follow this format in the same change.

## Sample

See [1.2.2_approve_booking.md](../specs/1_bookings_appointments/1.2_staff_booking_management/1.2.2_approve_booking.md) and its linked Test Design for the booking example.
