# Medora repository instructions

- Single Next.js `16.5.0` app (`app/`, `components/`, `lib/`, `supabase/migrations/`), managed with `pnpm@12.4.1`. Scripts: `dev`, `build`, `start`, `lint`, `test`, `test:unit`, `test:frontend`, `test:integration`, `test:watch`, `test:api`, `test:e2e`, `test:design`, `test:design:stamp`.
- Shared stack, `T5`/`T8`/`T10`/`T11`/`T12` test rules, and `O13–O15` orchestration rules live in `AGENTS.md`, `docs/agentic_workflows/`, and the skills below — read targeted headings/ranges rather than full 20+ KB statutes (`O15`).
- Procedures are packaged as Agent Skills (`O16`): `.github/skills/medora-*` (generated mirror of canonical `.agents/skills/`; edit only `.agents/skills/` then `pnpm skills:sync`). Load the matching skill (`medora-spec`, `medora-test-design`, `medora-implement`, `medora-verify`, `medora-orchestrate`, `medora-retrofit`) and run its scripts before reading statutes.
- Read `node_modules/next/dist/docs/` **only when touching unfamiliar Next.js 16 APIs** (`cacheComponents`, `"use cache"`, async `params`/`searchParams`, routing/proxy) — not before routine edits.
- Keep changes inside the requested feature's paths; no unrelated routes, modules, or migrations.
- No production placeholders (returning `null`, throwing "Not implemented") solely to satisfy a test import/compile; test doubles belong in test setup.
- Verification reports list exact commands run and outcomes (quoting only failing lines/assertions per `O15`), including anything not run and why.

## Governing the workflow (constitution)

- Precedence: `GOVERNANCE → INDEX → statute → agent/instruction` (`G3`). Start at `docs/agentic_workflows/INDEX.md`; change control is in `docs/agentic_workflows/GOVERNANCE.md` (`G5–G9`).
- Changes to `GOVERNANCE.md` or `INDEX.md` require explicit human approval (`G6`).
- Cite rules by ID and relative link (`G10`); keep rule IDs (`G/W/R/S/T/O/SB`) distinct from spec-instance IDs (`R/B/T/V`) and inventory IDs (`E/F/S`) (`G11`).
- After editing governed files, run the `G13` consistency check.
