---
name: medora-test-design
description: Use when writing or reviewing a Medora Test Design companion (Gate 2), choosing test layers, or writing/editing test files under tests/ (unit, functions, frontend, integration, api, e2e). Covers atomic OK/NG polarity, E2E budget, tenancy NG tests, isolation, and evidence.
---

# Medora Test Design & test authoring (Gate 2/3)

## 1. Layers (pick only what applies; state why in the companion)
| Layer | Dir | Use for |
|---|---|---|
| `unit` | `tests/unit/<feature>/` | Pure logic, validators, slot/date math (`Asia/Manila`), formatters; zero I/O; `it.each` tables |
| `function` | `tests/functions/<feature>/` | Server Actions / `lib/**` with predicate-enforcing double `tests/helpers/supabase-double.ts`; no FIFO mocks, no `as never` |
| `frontend` | `tests/frontend/<feature>/` | Client components: RTL + `userEvent`, `getByRole`/`getByLabelText`; actions mocked; no `.closest()`/Tailwind class asserts |
| `integration` | `tests/integration/<feature>/` | Real local Postgres: CRUD, constraints, `clinic_id` scoping, `NG-Auth`/`NG-Tenant` — **primary CRUD workhorse** |
| `api` | `tests/api/<feature>/` | Only when an `app/api/**/route.ts` handler is in scope |
| `e2e` | `tests/e2e/<feature>/` | Thin critical journeys; RSC Suspense, redirects, cookies |

Archetype pillars (S3): **EM** CRUD persistence + validation + form states + transitions + NG-Auth/NG-Tenant · **TF** step gating, revalidation/idempotency, `EMAIL_TRANSPORT=sink`, ~1 E2E OK + critical NG · **RA** scoping/filtering, empty/loading/error UI, not-found (no invented CRUD) · **AC** explicit OK grant + NG-Auth/NG-Tenant denial across actions/routes/pages.

## 2. Hard rules
- **T5 atomic polarity:** `1 test()/it() == 1 Case ID == 1 polarity`. Title: `S1.2.2:T1 [NG] — …`. `it.each` tables uniform polarity; no `if/else` by polarity. E2E: ≤1 `page.goto` per test, no goto loops (unless `[OK-RECOVERY]`).
- **T1/T2:** one journey + one terminal outcome per E2E test; validation permutations go to lower layers.
- **T6:** E2E budget **per feature**: ~1 canonical `[OK]` + 1–2 high-risk `[NG]`.
- **T7:** exactly one owner `S#:T#` marker per E2E test; sibling stories reference it in Scope and isolation.
- **T8:** mutating E2E `[OK]` verifies persisted state (reload/query), not toasts. Every authenticated action/route needs `[NG]` NG-Auth + NG-Tenant tests asserting denial **and unchanged DB**.
- **T9:** per-test fixtures via `test.extend` with `try/finally` cleanup `emails → bookings → clinics → auth.users`; never share a mutating clinic across workers.
- **T10:** every `tests/e2e/**/*.spec.ts` imports `test` from `tests/e2e/fixtures/medora.fixture.ts`, never `@playwright/test`.
- **T12:** Server Actions resolve `ActionResult`. Function/integration tests call them via `callAction(action(...))` (`tests/helpers/action-result.ts`) so `rejects.toThrow("<user-facing message>")` still applies; simulate redirects with `nextRedirectError(url)`; component tests mock `{ ok: true, data }` / `{ ok: false, error }`. Raw DB errors surface as `DEFAULT_ACTION_ERROR_MESSAGE` — never assert raw Supabase text reaching the caller.
- Isolation: `EMAIL_TRANSPORT=sink`, no `GMAIL_*`, never production data/credentials.

## 3. Companion (docs/test_designs/…, mirrors spec path)
- 7-column table: `| T ID | Layer | Polarity | Covers | Scenario / Input | Expected Oracle | Status |`. Layer ∈ `unit|function|frontend|integration|api|e2e`; Polarity ∈ `OK|NG|OK-RECOVERY` (`—` if retired); Status ∈ `planned|implemented|retired`.
- Walkthroughs (Tools, Prerequisites, 5-col Test data, numbered Pseudocode, one Mermaid flowchart) **only** for `e2e` and multi-step `api`/`integration` (S2).
- Every `B` covered or listed in **Explicitly untested behaviors** with reason + human approver.
- Leave `review_status: draft`; only humans set `approved`. `implemented` requires `approved`.
- After edits: `pnpm test:design:stamp`, then `pnpm test:design`.

## 4. Deterministic checks (run these instead of re-reading statutes)
```
node .agents/skills/medora-test-design/scripts/check-test-files.mjs <files or dirs>   # fast, scoped
pnpm test:design                                                                      # full gate
```
`check-test-files` flags: test titles without exactly one `[OK]|[NG]|[OK-RECOVERY]`, titles with both OK and NG, missing `S#:T#` marker (warning), `as never`, E2E specs not importing the medora fixture, >1 `page.goto` in an E2E file's single test (warning). Output is one line per issue; read a file only if it is flagged.

## 5. Gate 2 review (O13)
Substantive → one read-only reviewer, sequential passes with verdicts: **SDET** (T1–T10, layers, T5, T6, T7, T8, T9, T10) → **UX** (actions, states, accessible semantics). Minor → inline self-check.

Statute wins on conflict; read only the linked heading.

## Sources
- docs/agentic_workflows/testing_strategy.md#Test types and applicability
- docs/agentic_workflows/testing_strategy.md#Layer-allocation rubric (FE elements, business logic, CRUD)
- docs/agentic_workflows/testing_strategy.md#E2E journey design
- docs/agentic_workflows/testing_strategy.md#Isolation
- docs/agentic_workflows/testing_strategy.md#Writing and reviewing tests
- docs/agentic_workflows/spec_format.md#Test Design companion template
- docs/agentic_workflows/spec_format.md#Detailed test walkthroughs
- docs/agentic_workflows/spec_format.md#Archetype-driven test pillars
- docs/agentic_workflows/spec_format.md#Coverage and freshness rules
