<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## Medora Project Rules & Workflow Constitution

- **Canonical instructions & governance:** Follow [.github/copilot-instructions.md](./.github/copilot-instructions.md) and the V-Model agentic workflow constitution indexed in [docs/agentic_workflows/INDEX.md](./docs/agentic_workflows/INDEX.md) (authority and amendment rules in [docs/agentic_workflows/GOVERNANCE.md](./docs/agentic_workflows/GOVERNANCE.md), `G1–G14`). Precedence on conflict: `GOVERNANCE → INDEX → statute → agent/instruction` (`G3`).
- **Next.js 16.5.0 & stack conventions:** Single Next.js `16.5.0` App Router application (`app/`, `components/`, `lib/`, `supabase/migrations/`) managed with `pnpm@12.4.1` and Tailwind CSS v4 via `@tailwindcss/turbopack`. `next.config.ts` enables `cacheComponents: true` and `partialPrefetching: true`: wrap uncached dynamic reads (`cookies()`, `headers()`, async `params`/`searchParams`, uncached DB queries) in `<Suspense>` or opt into `"use cache"`, and always `await` `params` and `searchParams`.
- **Supabase service-role RLS-bypass guardrails:** `createSupabaseAdmin()` (`lib/supabase/admin.ts`) and `lib/db/audited-mutations.ts` (`createRecord`/`updateRecord`) use `SUPABASE_SERVICE_ROLE_KEY` and **bypass Postgres Row-Level Security (RLS)**. Every clinic-scoped query or mutation MUST explicitly enforce `.eq("clinic_id", clinicId)` (or equivalent tenant scoping) and validate caller authorization. Every authenticated Server Action or Route Handler MUST have explicit `NG-Auth` (unauthenticated/wrong-role denial) and `NG-Tenant` (cross-`clinic_id` denial with DB state unchanged) test coverage (`T8`).
- **Domain & test isolation guardrails:**
  - Respect `Asia/Manila` business-date and time boundaries rather than assuming UTC or browser-local dates match clinic time.
  - Isolate outbound email in tests with `EMAIL_TRANSPORT=sink` (never send live Gmail or leak `GMAIL_*` credentials during tests).
  - Never cast exported Server Action input objects with `as never` in tests—pass typed inputs matching the action contract.
- **6-layer test architecture & atomic polarity:** Medora uses six canonical test layers defined in [docs/agentic_workflows/testing_strategy.md](./docs/agentic_workflows/testing_strategy.md): `unit` (`tests/unit/<feature>/`), `function` (`tests/functions/<feature>/`), `frontend` (`tests/frontend/<feature>/`), `integration` (`tests/integration/<feature>/`), `api` (`tests/api/<feature>/`), and `e2e` (`tests/e2e/<feature>/`). Follow **Atomic Polarity (`T5`)**: `1 test()/it() == 1 Case ID == 1 Polarity [OK|NG]` (or `[OK-RECOVERY]` only when explicitly specced as a standalone behavior). Never bundle `OK` and `NG` journeys or multi-URL loops inside a single E2E `test()`.
- **Default test evidence & reports across all layers (`T10`):** All test runners emit reports/evidence under git-ignored `test-evidence-pilot/` by default for human verification: Vitest (`unit`/`function`/`frontend` via `pnpm test`/`test:unit`/`test:frontend`) writes `test-evidence-pilot/vitest/{results.json,junit.xml,report.html}`, Vitest integration (`pnpm test:integration`) writes `test-evidence-pilot/vitest-integration/{results.json,junit.xml,report.html}`, and Playwright (`pnpm test:api` / `pnpm test:e2e`) writes `test-evidence-pilot/playwright-results/results.json` and `test-evidence-pilot/playwright-report/index.html`. All `tests/e2e/**/*.spec.ts` files MUST import `test` from `tests/e2e/fixtures/medora.fixture.ts` (enforced by `pnpm test:design`) so `pnpm test:e2e` also captures numbered full-page screenshots after every UI interaction plus `trace.zip`.
- **Networked integration & E2E execution (`T11`):** Run `pnpm test:integration` and `pnpm test:e2e` outside the command sandbox with network bypass enabled. If host execution or network bypass is unavailable, report the command as not run with the specific blocker.
- **Specialist pre-gate reviews (`O13`):** Before submitting a story design spec (`docs/specs/**`) for human Gate 1 or a Test Design companion (`docs/test_designs/**`) for human Gate 2, run a read-only specialist review pass per [docs/agentic_workflows/orchestration.md](./docs/agentic_workflows/orchestration.md#specialist-pre-gate-review-o13) (e.g., UX Expert + Security/Domain reviewers at Gate 1; Software Quality / SDET Reviewer + UX Expert for UI/E2E at Gate 2) and resolve Critical/High findings before human approval.
