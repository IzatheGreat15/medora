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

- **Governance:** Follow [.github/copilot-instructions.md](./.github/copilot-instructions.md), [INDEX.md](./docs/agentic_workflows/INDEX.md), and [GOVERNANCE.md](./docs/agentic_workflows/GOVERNANCE.md) (`G1–G14`). Precedence: `GOVERNANCE → INDEX → statute → agent/instruction` (`G3`).
- **Stack (Next.js 16.5.0):** Single App Router app (`app/`, `components/`, `lib/`, `supabase/migrations/`), `pnpm@12.4.1`, Tailwind v4 (`@tailwindcss/turbopack`). With `cacheComponents: true` & `partialPrefetching: true`, wrap uncached dynamic reads in `<Suspense>` or `"use cache"`, and always `await` `params`/`searchParams`.
- **RLS-bypass & tenancy:** `createSupabaseAdmin()` (`lib/supabase/admin.ts`) and `lib/db/audited-mutations.ts` (`createRecord`/`updateRecord`) bypass Postgres RLS. Every clinic-scoped query/mutation MUST enforce `.eq("clinic_id", clinicId)` and caller auth; authenticated actions/routes require `NG-Auth` and `NG-Tenant` tests (`T8`).
- **Server Action results (`T12`):** Client-callable Server Actions return `ActionResult<T>` through `runAction()` (`lib/actions/`), throw `ActionError` for user-facing failures, and never return raw DB/Auth messages; clients use `unwrapActionResult()`, tests use `callAction()` (`tests/helpers/action-result.ts`). Production React masks thrown action messages, so a throw-only path is a production bug even when `next dev` shows the message.
- **Domain & isolation:** Use `Asia/Manila` for clinic business dates/times. Tests set `EMAIL_TRANSPORT=sink` (no live Gmail / `GMAIL_*` leaks) and never cast Server Action inputs `as never`.
- **Atomic polarity (`T5`):** `1 test()/it() == 1 Case ID == 1 [OK|NG]` (or standalone `[OK-RECOVERY]`) in `tests/{unit,functions,frontend,integration,api,e2e}/<feature>/`; E2E specs import `test` from `tests/e2e/fixtures/medora.fixture.ts` (`T10`).
- **Networked runs (`T11`):** Run `pnpm test:integration` and `pnpm test:e2e` (including focused runs) outside the sandbox with network bypass on the first attempt. If unavailable, report not run with the blocker.
- **Skills (`O16`):** Procedures live in `.agents/skills/medora-{spec,test-design,implement,verify,orchestrate,retrofit}/` (mirrored to `.claude/skills/` and `.github/skills/` by `pnpm skills:sync`; edit only `.agents/skills/`). Load the matching skill and run its bundled scripts instead of reading full statutes; read a statute only by the heading a skill links. Statutes remain authoritative (`G3`).
