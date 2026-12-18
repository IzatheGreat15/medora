# Medora repository instructions

- This is a single Next.js application (`medora`), not a backend/frontend monorepo. Feature code can span `app/`, `components/`, and `lib/`; Supabase schema changes live in `supabase/migrations/`.
- Use pnpm (declared as `pnpm@12.4.1` in `package.json`). Scripts include `dev`, `build`, `start`, `lint`, `test` (Vitest unit+function+frontend), `test:unit` (Vitest unit+function), `test:frontend` (Vitest frontend), `test:integration` (Vitest local-Supabase integration), `test:watch`, `test:api` (Playwright), `test:e2e` (Playwright E2E), `test:design`, and `test:design:stamp`. Per `T10` in `docs/agentic_workflows/testing_strategy.md`, all Vitest and Playwright test scripts save default evidence/reports under `test-evidence-pilot/` (JSON, JUnit XML, and HTML reports for Vitest; JSON, HTML report, and per-interaction screenshots + `trace.zip` for Playwright E2E). Test types, directories, atomic polarity, and isolation are defined in `docs/agentic_workflows/testing_strategy.md` — place tests under `tests/<type>/<feature>/`.
- Per `T11` in `docs/agentic_workflows/testing_strategy.md`, `pnpm test:integration` and `pnpm test:e2e` MUST run outside the command sandbox with network bypass enabled. If host execution or network bypass is unavailable, report the command as not run with the specific blocker.
- Follow `AGENTS.md`: this Next.js `16.5.0` version has breaking changes (`cacheComponents: true`, `partialPrefetching: true`, async `params`/`searchParams`, Tailwind v4 Turbopack). Read the relevant guide in `node_modules/next/dist/docs/` before changing application code, and heed its deprecation notices.
- `createSupabaseAdmin()` (`lib/supabase/admin.ts`) and `lib/db/audited-mutations.ts` use the service-role key and bypass Postgres RLS. Every clinic-scoped read or write MUST explicitly filter by `.eq("clinic_id", clinicId)` (or equivalent tenant boundary) and verify staff authorization; every authenticated action/route MUST include `NG-Auth` and `NG-Tenant` tests (`T8`).
- Keep changes inside the requested feature's paths. Do not modify unrelated routes, modules, or migrations.
- Do not add production placeholders (returning `null`, throwing "Not implemented") solely to make a test import or compile. Test doubles belong in test setup.
- When reporting verification, list the exact commands run and their outcomes, including failures and anything not run.
- The agentic workflow is governed as a constitution under `docs/agentic_workflows/`. Start at `INDEX.md`; authority and change control are in `GOVERNANCE.md`.

## Governing the workflow (constitution)

- `docs/agentic_workflows/GOVERNANCE.md` is the rule for making rules. It controls how this file, the agents, the scoped instructions, and the statutes may be changed. Precedence on conflict: GOVERNANCE → INDEX → statute → agent/instruction (G3).
- To change any governed rule, follow the amendment process (G5–G9): name the rule IDs affected, keep all referencing layers consistent in the same commit, never reuse IDs, and run the consistency check (G13).
- Changes to `GOVERNANCE.md` or `INDEX.md` require explicit human approval (G6) — do not apply them autonomously.
- Cite rules by ID and relative link (G10); keep rule-level IDs (`G/W/R/S/T/O/SB`) distinct from story-scoped spec-instance IDs (`R/B/T/V` inside `S#`) and inventory IDs (`E/F/S`) (G11).
