---
name: medora-verify
description: Use when running Medora tests, lint, or build, verifying an implementation or characterization tests (Verifier role, Gate 5), triaging test failures, or writing a verification report. Summarizes test-evidence-pilot results tersely instead of reading raw reports.
---

# Medora verification (Verifier, Gate 5)

The Verifier reports; it never fixes.

## 1. Command matrix
| Command | Scope | Sandbox |
|---|---|---|
| `pnpm test:design` | Static Test Design/AST/freshness + skill checks | sandbox OK |
| `pnpm test` | Vitest unit + function + frontend | sandbox OK |
| `pnpm test:unit` / `pnpm test:frontend` | Subsets of the above | sandbox OK |
| `pnpm test:integration` | Vitest vs local Supabase Postgres | **outside sandbox + network, first attempt (T11)** |
| `pnpm test:api` | Playwright API project | needs running services |
| `pnpm test:e2e` | Playwright E2E (screenshots + trace) | **outside sandbox + network, first attempt (T11)** |
| `pnpm lint` / `pnpm build` | ESLint / Next build | sandbox OK |

Focused run: append a path, e.g. `pnpm test tests/unit/bookings` or `pnpm test:e2e tests/e2e/bookings/x.spec.ts`.
If integration/E2E cannot run on the host with network → report **not run** + the specific blocker. A sandboxed run is not valid verification.

## 2. Order
1. `pnpm test:design` → BLOCKED if companion missing/stale/unapproved or behaviors uncovered.
2. Focused tests for the story, then regression scope.
3. Single final pass: `pnpm lint`, `pnpm build` (O15 — not during inner loops).
4. Retrofit: confirm zero production diff (`git diff --stat -- app lib components supabase`).
5. Downstream compliance (O13): diff matches spec + Test Design; tenancy (`medora-implement` check-tenancy script), NG-Auth/NG-Tenant present, `Asia/Manila`, cacheComponents rules.

## 3. Read results deterministically (never open raw reports)
```
node .agents/skills/medora-verify/scripts/summarize-results.mjs              # all layers
node .agents/skills/medora-verify/scripts/summarize-results.mjs --layer playwright
```
Parses `test-evidence-pilot/{vitest,vitest-integration,playwright-results}/results.json` and prints per-layer counts plus each failure (file, title, first 3 error lines, ANSI stripped). Missing report → `not run`. Pipe long command output through it instead of pasting logs. Open HTML/screenshots only when debugging a visual failure.

## 4. Report format
```
## Verification — S#.#.# (YYYY-MM-DD, Asia/Manila)
| Command | Result | Notes |
|---|---|---|
| pnpm test:design | PASS | |
| pnpm test tests/unit/<feature> | FAIL 1/24 | S1.2.3:T4 [NG] — expected 403, got 200 |
| pnpm test:e2e … | NOT RUN | blocker: local Supabase not reachable |
Scope conformance: …  ·  Production diff (retrofit): none
```
Quote only failing assertions. Add a `V#` row to the spec's Section 7.

Statute wins on conflict; read only the linked heading.

## Sources
- docs/agentic_workflows/testing_strategy.md#Commands
- docs/agentic_workflows/testing_strategy.md#Isolation
- docs/agentic_workflows/testing_strategy.md#E2E journey design
- docs/agentic_workflows/spec_format.md#Gate mapping
- docs/agentic_workflows/orchestration.md#Context & read-budget hygiene (O15)
- docs/agentic_workflows/orchestration.md#Upstream vs. downstream review tiering (O13)
