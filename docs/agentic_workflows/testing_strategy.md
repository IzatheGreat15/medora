# Testing strategy

> **Layer:** Statute (prefix `T`). Governed by [GOVERNANCE.md](./GOVERNANCE.md); indexed in [INDEX.md](./INDEX.md). Canonical owner of test types, directories, isolation, and commands (`G14`).
>
> **Status:** Vitest and Playwright are configured across six canonical test layers. Unit/function/frontend tests run with `pnpm test` (`test:unit`, `test:frontend`); local-Supabase integration tests run with `pnpm test:integration`; Playwright API/E2E projects run with `pnpm test:api` and `pnpm test:e2e`. Static AST Test Design consistency runs with `pnpm test:design`.

This statute defines test execution, layer allocation, atomic polarity, and isolation. Test-case design, `T` IDs, behavior coverage, and freshness are defined by [spec_format.md](./spec_format.md).

## Test types and applicability

| Layer | Tool & Runtime | Tests | Directory |
|---|---|---|---|
| `unit` | Vitest (`node`) | Pure domain logic, validators, slot/date math, template rendering, and formatters; zero I/O | `tests/unit/<feature>/` |
| `function` | Vitest (`node`) | Server Actions and `lib/**` behavior using predicate-enforcing relational doubles (never FIFO shift mocks or `as never` on valid action inputs) | `tests/functions/<feature>/` |
| `frontend` | Vitest (`jsdom`) + React Testing Library + `userEvent` | Client-component interactions, semantic roles/labels, validation UI, conditional states, modals/drawers, and callbacks; actions mocked (no `.closest()`/Tailwind class assertions or `noValidate` hacks) | `tests/frontend/<feature>/` |
| `integration` | Vitest (`node`) + local Supabase Postgres + `EMAIL_TRANSPORT=sink` | Server Actions and `lib/db/` persistence against real Postgres schema, constraints, SQL filters, and `clinic_id` tenant scoping; cookie/session redirects belong in `api`/`e2e` | `tests/integration/<feature>/` |
| `api` | Playwright `APIRequestContext` | HTTP contract, status, auth/cookies, and response behavior of `app/api/**/route.ts` handlers | `tests/api/<feature>/` |
| `e2e` | Playwright browser + isolated DB + `EMAIL_TRANSPORT=sink` | Thin layer of critical, atomic cross-layer user journeys through the running Next.js application | `tests/e2e/<feature>/` |

Do not force every layer onto each story:

- Pure business logic and normalization belong in `unit` (`node`, table-driven `it.each` matrices).
- Server Actions are tested in `function` (fast relational doubles) and/or `integration` (real local Postgres CRUD/constraints); use `api` only when an `app/api/**/route.ts` handler is in scope.
- Use `frontend` for client components. Async Server Components, RSC `<Suspense>` hydration, cookie/session redirects, and full-page journeys belong in `e2e`.
- Keep E2E selective (`T6`). Prefer `unit`/`function`/`frontend` coverage for detailed branches and boundary matrices, and use `e2e` for critical cross-layer journeys.
- A Test Design must state why each layer applies or does not apply to the story. Its detailed cases are approved separately from the story spec's high-level test approach.

## Layer-allocation rubric (FE elements, business logic, CRUD)

| Concern | `unit` / `function` | `frontend` | `integration` / `api` | `e2e` |
|---|---|---|---|---|
| **FE Elements** | Never (no DOM). | **Primary owner:** accessible roles/labels (`getByRole`/`getByLabelText`), disabled/loading/submitting states, dependent select resets, modals/drawers, empty/no-match/error alerts, client input gates. | Never (no DOM). | **Journey smoke only:** RSC `<Suspense>` hydration, real route transitions/redirects, focus/navigation blockers. Never test field-by-field disabled permutations here. |
| **Business Logic** | **Primary owner:** slot overlap math, `Asia/Manila` date boundaries, price/duration overrides, status mapping, normalization/length bounds, template variable escaping (`it.each` matrices of uniform polarity). | UI-derived display logic only (wizard step gating, summary/total formatting from props). | Stateful domain invariants against real DB (status transitions, plan limits, owner/self-protection, email queue claim/retry). | Cross-actor or runtime-coupled invariants only (e.g., two-browser competing-slot conflict, expired-trial redirect). |
| **CRUD Testing** | Pure payload parsers/normalizers (`unit`) + action guard & relational-double checks (`function`). | Pending/optimistic UI states, refresh callbacks, success/error feedback on mocked CRUD resolve/reject. | **Primary CRUD workhorse (OK + NG):** Create/Read/Filter/Update/Delete/Soft-Deactivate against real Postgres; verify rows, audit columns, constraints, `NG-Auth`, and `NG-Tenant`. | **1 canonical `OK` journey** per CRUD entity/critical flow verifying UI → server → persisted DB state survives reload/query, plus **1–2 critical `NG` cross-layer guardrails** (`T6`, `T8`). |

## E2E journey design

- **T1** Design every E2E case around **one coherent user journey and one terminal observable outcome**, never combining independent scenarios or chaining unrelated `NG → OK` recovery steps inside a single test. Start at a real user-reachable entry point, exercise the running application through browser interactions, and verify the resulting user-visible behavior. A recovery sequence (`[OK-RECOVERY]`) is permitted only when recovery itself is an explicitly specced standalone `B#` behavior.
- **T2** Select distinct journeys according to the story's behavior and risk, rather than requiring every variant for every feature. Examples include a successful booking, no available times, an invalid clinic link, and a slot taken after selection. Keep independent outcomes in separate `test()` blocks. Cover exhaustive validation boundaries, malformed payload permutations, and states unreachable through the UI at `unit`, `function`, `frontend`, or `api` layers instead of forcing them into E2E.
- **T3** Make each journey repeatable and isolated: describe its synthetic data, prerequisites, setup, observable assertions, and cleanup in the Test Design. Use a dedicated test database or isolated fixtures as specified in `T9`, and isolate email with `EMAIL_TRANSPORT=sink`. For a competing-booking scenario, arrange for a separate actor to complete the competing booking after the user selects the slot and before submission; wait for its completion explicitly and assert the resulting user-visible outcome. Do not rely on arbitrary sleeps or uncontrolled races. Never invent recovery behavior that the approved story contract does not establish.
- **T4** — *retired, superseded by `T7`.*
- **T5 — Atomic Polarity.** Enforce `1 test()/it() == 1 Case ID == 1 Polarity` (`[OK]`, `[NG]`, or `[OK-RECOVERY]`) across all layers. Parameterized `it.each` / `test.each` tables must have uniform polarity per table (never mix `OK` and `NG` rows in one `it.each` or branch with `if/else` inside a loop). In `tests/e2e/**`, each `test()` block must execute at most one `page.goto(...)` and never loop `page.goto(...)` across multiple fixtures unless explicitly tagged `[OK-RECOVERY]`.
- **T6 — Feature-Scoped E2E Budget & NG Admission Gate.** Budget E2E cases **per Feature** (not per Story): target ~1 canonical `[OK]` user journey plus 1–2 high-risk cross-layer `[NG]` guardrails (e.g., auth/role redirect, invalid/ineligible public link, concurrent slot conflict). Reject field-level validation permutations at Gate 2 for E2E and allocate them to `unit`, `function`, or `frontend`.
- **T7 — Single-Owner E2E Traceability.** Every E2E `test()` block carries **exactly one** owner `<story-id>:<T-id>` marker plus its polarity tag (`[OK]` / `[NG]` / `[OK-RECOVERY]`) in its test title (e.g., `S1.1.1:T9 [OK] — patient submits a multi-service booking`). When a single E2E journey traverses multiple stories, assign one owner story/case ID; sibling story Test Designs reference that owner case in their `Scope and isolation` section rather than stuffing multiple `S#:T#` markers into one test title.
- **T8 — CRUD Persistence & Mandatory `NG-Auth` / `NG-Tenant` Guardrails.** Every mutating `E2E [OK]` CRUD test must verify persisted state (via page reload, subsequent UI read, or isolated DB query) rather than asserting toasts alone. Because `createSupabaseAdmin()` (`lib/supabase/admin.ts`) and `lib/db/audited-mutations.ts` bypass Postgres RLS via the service-role key, every authenticated Server Action and Route Handler MUST have explicit `[NG]` tests covering unauthorized/wrong-role access (`NG-Auth`) and cross-`clinic_id` access (`NG-Tenant`) asserting denial and unchanged DB state.
- **T9 — Parallel-Safe Ephemeral Fixtures & Zero-Leak Env Isolation.** Never share one mutating clinic across parallel Playwright workers (`fullyParallel: true`). Provision per-test synthetic fixtures via Playwright `test.extend` with guaranteed `try/finally` cleanup deleting `emails → bookings → clinics → auth.users` even on failure. In `playwright.config.ts`, verify `NEXT_PUBLIC_SUPABASE_ANON_KEY` aligns with `E2E_SUPABASE_URL` when `E2E_TEST_DATABASE=1`, and enforce `EMAIL_TRANSPORT=sink` while stripping `GMAIL_REFRESH_TOKEN` unless live Gmail is explicitly opted in.
- **T10 — Default Test Evidence & Reports Across All Layers.** Every default test runner command MUST leave machine-readable and human-verifiable evidence/reports under git-ignored `test-evidence-pilot/` without requiring opt-in flags or separate evidence scripts:
  - **Vitest `unit` / `function` / `frontend` (`vitest.config.mts` via `pnpm test`, `pnpm test:unit`, `pnpm test:frontend`):** writes JSON (`test-evidence-pilot/vitest/results.json`), JUnit XML (`test-evidence-pilot/vitest/junit.xml`), and a self-contained HTML report (`test-evidence-pilot/vitest/report.html`) via `tests/reporters/html-evidence-reporter.ts`.
  - **Vitest `integration` (`vitest.integration.config.mts` via `pnpm test:integration`):** writes JSON (`test-evidence-pilot/vitest-integration/results.json`), JUnit XML (`test-evidence-pilot/vitest-integration/junit.xml`), and a self-contained HTML report (`test-evidence-pilot/vitest-integration/report.html`) in a separate directory so integration runs do not overwrite lower-layer reports.
  - **Playwright `api` & `e2e` (`playwright.config.ts` via `pnpm test:api`, `pnpm test:e2e`):** writes JSON results (`test-evidence-pilot/playwright-results/results.json`) and an interactive HTML report (`test-evidence-pilot/playwright-report/index.html`). In addition, every E2E spec under `tests/e2e/**/*.spec.ts` MUST import `test` from `tests/e2e/fixtures/medora.fixture.ts` (never directly from `@playwright/test`), enforced statically by `pnpm test:design`. Running `pnpm test:e2e` unconditionally instruments `Page` navigations/interactions and `Locator` UI interactions via `tests/e2e/fixtures/evidence.ts` (`instrumentPageForEvidence`) to save numbered full-page PNGs (`<NN>-<slug>.png`) after each interaction, alongside `test-finished-1.png` and `trace.zip`.
  - Evidence runs MUST uphold `T9` zero-leak isolation (`E2E_TEST_DATABASE=1`, `EMAIL_TRANSPORT=sink`, `GMAIL_REFRESH_TOKEN` cleared/stripped); never point Playwright or integration tests at an unisolated server or database carrying live credentials.
- **T11 — Networked Integration & E2E Execution.** Run `pnpm test:integration` and `pnpm test:e2e` (including focused single-file integration or E2E runs) outside the command sandbox with network bypass enabled **on the first attempt** — do not try running them inside the sandbox first. These commands require host-network access to local or dedicated test services and browser infrastructure; do not treat a sandboxed run as valid verification. If host execution or network bypass is unavailable, report the applicable command as not run with the specific blocker.
- **T12 — Server Action Result Contract.** Client-callable Server Actions return `ActionResult<T>` (`lib/actions/result.ts`) instead of throwing, because production React replaces thrown Server Action messages with a generic digest ("Minified React error #441"). Inside an action, expected user-facing failures throw `ActionError`; the exported action body runs in `runAction()` (`lib/actions/run-action.ts`), which returns `{ ok: false, error }` with that message, re-throws Next.js control flow (`redirect()`, `notFound()`), and logs any other error server-side while returning the generic `"Something went wrong. Please try again."` — raw Supabase/DB messages are never returned. Clients call `unwrapActionResult(await action(...))`. In specs and Test Designs, an action that "returns X" means `{ ok: true, data: X }` and one that "rejects/throws with M" means `{ ok: false, error: M }`. Function and integration tests call actions through `callAction()` (`tests/helpers/action-result.ts`), simulate redirects with `nextRedirectError()`, and component tests mock action results with `{ ok: true, data }` / `{ ok: false, error }`. Form actions driven by `useActionState` (`signIn`, `cancelUpdatedBooking`, `resetEmailTemplate`) and the redirecting `logout` keep their own shapes.

## Commands

| Command | Scope |
|---|---|
| `pnpm test` | Vitest `unit` + `function` + `frontend` tests with default JSON, JUnit XML, and HTML reports (`T10`) |
| `pnpm test:unit` | Vitest `unit` + `function` tests (`node` runtime) with default JSON, JUnit XML, and HTML reports (`T10`) |
| `pnpm test:frontend` | Vitest `frontend` tests (`jsdom` + RTL) with default JSON, JUnit XML, and HTML reports (`T10`) |
| `pnpm test:integration` | Vitest `integration` tests against local Supabase Postgres with default JSON, JUnit XML, and HTML reports (`T10`); must run outside the command sandbox with network bypass on the first attempt (`T11`) |
| `pnpm test:api` | Playwright API project (`tests/api/`) with default JSON and HTML reports (`T10`) |
| `pnpm test:e2e` | Playwright E2E project (`tests/e2e/`) with default per-interaction screenshots, `trace.zip`, JSON, and HTML report (`T10`); must run outside the command sandbox with network bypass on the first attempt (`T11`) |
| `pnpm test:design` | Static AST Test Design checker (links, 7-column schema, polarity, single-owner E2E, `medora.fixture` E2E import (`T10`), non-empty test bodies, `paths` existence, freshness; Forward Gate 3 compatible) |
| `pnpm test:design:stamp` | Refreshes contract fingerprints; changed approved designs return to draft |
| `pnpm lint` | ESLint |
| `pnpm build` | Next.js production build |

Static design validation (`pnpm test:design`) is intentionally decoupled from runtime test execution (`pnpm test`, `pnpm test:integration`, `pnpm test:e2e`) so Forward-loop Gate 3 red tests remain valid before implementation. CI runs the fast `check` job (`test:design`, `lint`, `test`, `build`) on every PR/push, and an optional `db-integration-e2e` job (local Supabase + `EMAIL_TRANSPORT=sink`) on manual dispatch or when `vars.ENABLE_SUPABASE_CI == '1'`; when `E2E_TEST_DATABASE=1` is enabled, E2E runs must execute a non-zero test count rather than silently passing via `test.skip`.

## Isolation

- **Unit (`node`):** pure logic only; zero database, network, or filesystem calls.
- **Function (`node`):** never connect to a real Supabase project. Use a predicate-enforcing relational double (`tests/helpers/supabase-double.ts`) and typed action inputs (no `as never` casts on valid payloads).
- **Frontend (`jsdom`):** mock Server Actions and network boundaries; interact via `userEvent` and semantic RTL queries.
- **Email and other external effects:** set `EMAIL_TRANSPORT=sink` (or replace senders/providers with test doubles); assert calls/payloads without sending real messages.
- **Integration / API / E2E:** use local Supabase (`supabase start`) or a dedicated test Supabase project with ephemeral per-test fixtures (`T9`) and `EMAIL_TRANSPORT=sink`. Never use production credentials or data.
- **Integration / E2E execution environment:** run these suites on the host outside the command sandbox with network bypass enabled on the first attempt (`T11`) — do not try sandboxed execution first; otherwise report them as not run.
- For any story, record required fixtures and external-service doubles in the linked Test Design.

## Writing and reviewing tests

1. Architect defines observable behavior and a high-level test approach in the story spec.
2. Test Author creates detailed test cases in the linked companion, maps each `T` to `B` IDs, and leaves `review_status: draft`.
3. Human approves the Test Design before test implementation. Test Author then writes tests under the corresponding type/feature directory and includes exactly one `<story-id>:<T-id>` marker plus `[OK]`/`[NG]`/`[OK-RECOVERY]` polarity tag in each test title.
4. The Test Author marks a case `implemented` only after `review_status` is `approved` and that marker exists in its correct test directory. `pnpm test:design` verifies this structural link via TypeScript AST and detects stale contract fingerprints.
5. The Verifier runs the applicable focused tests and regression scope, checks the approved design-to-test mapping, and reports exact commands and outcomes.

The checker verifies links, IDs, declared coverage, and freshness; it cannot judge whether an assertion meaningfully proves behavior. That remains a human-review and Verifier responsibility.

## Environment decision still open

Before requiring API/E2E in CI, decide how to provide an isolated Supabase test environment, how email is captured or disabled, and whether E2E is required or informational. Until then, report API/E2E as not run when their prerequisites are unavailable; do not silently substitute production services.

## Amendment record — 2026-12-23 (Server Action result contract, T12)

- **Rules affected:** Added `T12` to [testing_strategy.md](./testing_strategy.md#e2e-journey-design); coordinated across `AGENTS.md`, `.github/agents/coder.agent.md`, `.github/agents/test-author.agent.md`, `.agents/skills/medora-implement/SKILL.md`, and `.agents/skills/medora-test-design/SKILL.md` (mirrored by `pnpm skills:sync`) under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13). Story contracts updated where they stated raw-error propagation: `S2.1.6` (`B2`, Test plan; restamped), `S2.2.8` (`B1`; restamped), and Section 5 notes in `S2.1.1` / `S2.1.6`; Test Design rows `S2.1.1:T6`, `S2.1.6:T2`, `S2.2.8:T3`, `S1.2.2:T9`, `S1.2.3:T8`.
- **Reason:** E2E against the production build (`PLAYWRIGHT_USE_BUILD=1`) failed `S2.1.2:T12`, `S2.2.3:T14`, `S1.1.4:T10`, and the cross-clinic branch `NG-Tenant` journey: thrown Server Action messages ("Branch not found…", "no longer available") reached users as "Minified React error #441". `next dev` keeps the messages, so the defect was invisible in local runs. The human owner chose a project-wide convention over per-action fixes.
- **Impact:** Every client-callable action in `app/**/actions.ts`, `components/settings/actions.ts`, and `components/settings/settings-data-actions.ts` is wrapped in `runAction()`; user-facing throws (including `requirePermission` denials) are `ActionError`; raw DB/Auth messages now surface as the generic message (logged server-side). `updateBookingStatus` reports a post-update email failure as "The booking was approved/declined, but the notification email could not be sent."; `createClinicStaff` maps Supabase `email_exists` to "A user with this email address already exists.". `S2.1.6` and `S2.2.8` Test Designs returned to `review_status: draft` and need human re-approval (`G6`/Gate 2).
- **Consistency check:** see the verification note for this change (Vitest, integration, production-build E2E, `pnpm test:design`).

## Amendment record — 2026-12-19 (First-attempt unsandboxed networked integration & E2E execution, T11)

- **Rules affected:** Amended `T11`, `## Commands`, and `## Isolation` in [testing_strategy.md](./testing_strategy.md); coordinated across `AGENTS.md`, `.github/copilot-instructions.md`, `.github/agents/test-author.agent.md`, `.github/agents/verifier.agent.md`, and `.github/agents/coder.agent.md` under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Existing `T11` required unsandboxed execution with network bypass but did not explicitly forbid trying the sandbox first, leaving room for harnesses with a default try-sandboxed-first policy to waste a first attempt inside the sandbox; focused runs in `coder.agent.md` also lacked a `T11` reference.
- **Impact:** `pnpm test:integration` and `pnpm test:e2e` (including focused single-file integration or E2E runs) must execute outside the command sandbox with network bypass enabled on the first attempt — never attempting sandboxed execution first.
- **Consistency check:** PASS: `pnpm test:design` passed (`22/22` tests plus static Test Design validation); `T11` is defined once in the statute and mirrored consistently across all six affected files (`testing_strategy.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `.github/agents/test-author.agent.md`, `.github/agents/verifier.agent.md`, and `.github/agents/coder.agent.md`), all relative links and heading fragments (`#e2e-journey-design`, `#3-amendment-process-g5g9`, `#5-consistency-check-g13`) resolve, and canonical test vocabularies remain unchanged.

## Amendment record — 2026-12-18 (Networked integration & E2E execution, T11)

- **Rules affected:** New `T11` and amended `## Commands` / `## Isolation` in [testing_strategy.md](./testing_strategy.md); coordinated across `AGENTS.md`, `.github/copilot-instructions.md`, `.github/agents/test-author.agent.md`, and `.github/agents/verifier.agent.md` under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Integration and E2E suites require host network access to local or dedicated test services and browser infrastructure, so command-sandbox runs cannot provide valid verification.
- **Impact:** `pnpm test:integration` and `pnpm test:e2e` must execute outside the command sandbox with network bypass enabled; unavailable host execution or network bypass is reported as a blocker rather than a test result.
- **Consistency check:** PASS: `pnpm test:design` passed (`16/16` tests plus static Test Design validation); `T11` is defined once in the statute and mirrored consistently across the five affected operational files, the amended relative links and heading fragments resolve, and the canonical test vocabularies remain unchanged.

## Amendment record — 2026-12-18 (Default test evidence & reports across all layers, T10)

- **Rules affected:** Amended `T10` and `## Commands` in [testing_strategy.md](./testing_strategy.md); coordinated across `AGENTS.md`, `.github/copilot-instructions.md`, `.github/agents/test-author.agent.md`, `.github/agents/verifier.agent.md`, [workable_implementation.md](./workable_implementation.md), `vitest.config.mts`, `vitest.integration.config.mts`, `tests/reporters/html-evidence-reporter.ts`, `package.json`, `README.md`, and `.github/workflows/ci.yml` under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Require every test layer (`unit`, `function`, `frontend`, `integration`, `api`, `e2e`) to emit machine-readable and human-verifiable evidence/reports under git-ignored `test-evidence-pilot/` by default, matching the default evidence guarantee previously established for E2E.
- **Impact:** Added self-contained `HtmlEvidenceReporter` (`tests/reporters/html-evidence-reporter.ts`); configured `vitest.config.mts` (`test-evidence-pilot/vitest/{results.json,junit.xml,report.html}`) and `vitest.integration.config.mts` (`test-evidence-pilot/vitest-integration/{results.json,junit.xml,report.html}`); removed one-off `test:evidence:vitest` script from `package.json`; updated CI `check` job to upload `vitest-evidence` artifacts; updated `T10`, `AGENTS.md`, `.github/copilot-instructions.md`, agent profiles, and `README.md`.
- **Consistency check:** PASS: `T10` is defined once in `testing_strategy.md` and mirrored across `AGENTS.md`, `.github/copilot-instructions.md`, agent profiles, `workable_implementation.md`, `vitest.config.mts`, `vitest.integration.config.mts`, `tests/reporters/html-evidence-reporter.ts`, `package.json`, `README.md`, and `.github/workflows/ci.yml`; relative links and heading fragments resolve, and default Vitest/Playwright evidence paths match `test-evidence-pilot/`.

## Amendment record — 2026-12-16 (Per-interaction E2E evidence collection, T10)

- **Rules affected:** New `T10` in [testing_strategy.md](./testing_strategy.md); coordinated across [spec_format.md](./spec_format.md), [workable_implementation.md](./workable_implementation.md), [retrofit_existing_features.md](./retrofit_existing_features.md), `AGENTS.md`, `.github/copilot-instructions.md`, `.github/agents/*.agent.md`, `package.json`, `README.md`, and `scripts/check-test-designs.mjs` under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Institutionalize per-interaction E2E evidence collection as the default behavior of `pnpm test:e2e` (`playwright.config.ts`), capturing numbered full-page screenshots per UI interaction alongside `test-finished-1.png`, `trace.zip`, JSON results, and HTML report rather than gating it behind a separate command or env flag.
- **Impact:** All `tests/e2e/**/*.spec.ts` files must import `test` from `tests/e2e/fixtures/medora.fixture.ts` (statically enforced by `pnpm test:design`); `playwright.config.ts` and `tests/e2e/fixtures/evidence.ts` capture per-interaction evidence by default on every `pnpm test:e2e` run (separate `playwright.evidence.config.ts` and `test:evidence:e2e` removed); `AGENTS.md`, `.github/copilot-instructions.md`, agent profiles, and workflow statutes cite `T1–T10`.
- **Consistency check:** PASS: checked 14 governed files and 105 prose relative links/heading fragments (zero broken links, zero stale `T1–T9`/`T1–T4` references outside amendment records, `T10` defined once, zero active `playwright.evidence.config.ts`/`test:evidence:e2e`/`E2E_EVIDENCE_PILOT` references, canonical status and 6-layer vocabularies intact); `pnpm test:design` passed (`15/15` unit tests + static AST validation) and default `pnpm test:e2e` passed (`10/10` tests with per-interaction screenshots, traces, JSON, and HTML report).

## Amendment record — 2026-12-15 (6-layer architecture & atomic polarity)

- **Rules affected:** Amended `T1`, retired `T4` (superseded by `T7`), added `T5–T9`; coordinated with `S2–S3` in [spec_format.md](./spec_format.md), `G1/G4/G8/G11` in [GOVERNANCE.md](./GOVERNANCE.md), `O11` in [orchestration.md](./orchestration.md), `AGENTS.md`, `.github/copilot-instructions.md`, `.github/agents/*.agent.md`, and `.github/workflows/ci.yml` under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Eliminate OK/NG bundling in E2E and lower-layer tests, introduce pure `unit` and local-Supabase `integration` tiers, establish feature-scoped E2E budgets and single-owner E2E traceability, enforce `NG-Auth`/`NG-Tenant` guardrails for `createSupabaseAdmin()`, and isolate email via `EMAIL_TRANSPORT=sink`.
- **Impact:** Companion tables adopt the 7-column schema with explicit `Layer` and `Polarity`; `scripts/check-test-designs.mjs` enforces AST marker/polarity/single-`page.goto` rules while remaining Forward Gate 3 compatible; CI gains an opt-in `db-integration-e2e` job.
- **Consistency check:** PASS: `T1`, retired `T4`, and `T5–T9` are defined consistently with `S2–S3` in [spec_format.md](./spec_format.md), `G1/G4/G8/G11` in [GOVERNANCE.md](./GOVERNANCE.md), `O11` in [orchestration.md](./orchestration.md), operational instructions, and CI workflow; relative links, heading fragments, and 6-layer vocabularies resolve and `pnpm test:design` passes.

## Amendment record — 2026-12-04 (E2E journeys)

- **Rules affected:** New [T1–T4](#e2e-journey-design), under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Make E2E cases meaningful user journeys with separate outcomes, appropriate layer selection, reliable competing-booking setup, and story-level traceability.
- **Impact:** The Test Author, Verifier, Architect, spec format, and forward/retrofit Gate 2 guidance reference these rules. Existing designs and tests are not automatically changed; evidence screenshots and reports remain a pilot. No commands, test types, approval gates, or story contracts change.
- **Consistency check:** PASS: relative links and heading fragments in the amended files resolve; rule IDs `T1`–`T4` are defined once and referenced by the affected guidance. Canonical statuses, test types, and approval gates are unchanged; Architect, Test Author, Verifier, and both workflow gates reference the new rules. `pnpm test:design` passed. The first custom reference check failed because its shell input did not preserve the en dash; the corrected check passed.

## Amendment record — 2026-11-30

- **Rules affected:** `G7`, `G13`, and `G14`.
- **Reason:** Clarify that test types and execution live here while detailed, Test Author-owned test cases live in the linked companion.
- **Impact:** `spec_format.md`, both workflow guides, the Test Author and Verifier agents, `package.json`, and CI are updated in the same change.
