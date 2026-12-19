# Adopting a V-Model agent workflow in Medora

> **Layer:** Statute (prefix `W`). Governed by [GOVERNANCE.md](./GOVERNANCE.md); indexed in [INDEX.md](./INDEX.md). Amendments follow `G5–G9`.

## Recommendation

The shared Architect → Test Author → Coder → Verifier workflow is workable here, but the sample's `backend/` and `frontend/` split is not a fit for this repository. Medora is a single Next.js application. Its route handlers, server actions, UI, shared libraries, and Supabase migrations live in different top-level folders, and a feature can cross several of them.

Keep the four roles shared and put reusable rules in the repository instructions and workflow statutes. Path-scoped instruction files are optional exceptions: add one only when a specific set of paths needs a rule that is not appropriate for every feature. Do not create one file per feature by default.

This guide covers the forward loop for new or changed behavior. Medora's existing features have no specs or tests, so they enter through the companion retrofit loop in [retrofit_existing_features.md](./retrofit_existing_features.md): same agents, any applicable path-scoped exceptions, spec layout, and gates, but with as-is specs and passing characterization tests instead of failing ones. A retrofitted feature later joins the forward loop by editing its existing spec, so the two plans share artifacts instead of forking them.

## What exists today

- [package.json](../../package.json) identifies the app as `medora`, pins Next.js `16.5.0`, and declares `pnpm@12.4.1` as its package manager.
- The package scripts include `test` (Vitest unit+function+frontend), `test:unit`, `test:frontend`, `test:integration`, `test:api` and `test:e2e` (Playwright), `test:design` (static AST design consistency), `test:design:stamp`, plus `dev`, `build`, `start`, `lint`, and `postinstall`.
- Six canonical test layers live under `tests/` (`unit`, `functions`, `frontend`, `integration`, `api`, `e2e`); Epic 1 (Bookings) has 12 as-is story specs, 12 Test Design companions, and atomic unit/function/frontend/E2E suites.
- Every story spec links to a Test Author-owned companion under `docs/test_designs/`. The `test:design` command checks links, coverage mappings, implementation markers, and source-contract fingerprints.
- The application code is organized under [app/](../../app), [components/](../../components), and [lib/](../../lib). For example, booking-related files are spread across `app/(dashboard)/bookings/`, `app/bookings/`, `app/book-an-appointment/`, `components/booking/`, `components/bookings/`, and `lib/booking/`.
- Supabase schema changes are in [supabase/migrations/](../../supabase/migrations/).
- The workflow setup added `.github/copilot-instructions.md`, `.github/agents/` (four roles), and `docs/`. A booking-scoped instruction was initially added, then removed because its rules were shared or already owned by the statutes. No path-scoped instruction is currently required.
- The existing [AGENTS.md](../../AGENTS.md) contains Next.js-specific guidance. Keep it; do not replace or casually duplicate its instructions.

These are observations of the current checkout, not a promise that the layout will stay unchanged. Recheck them when adopting the workflow.

## Current layout

The shared roles, statutes, runner configuration, and consistency checker are present. The isolated Supabase/email environment and the complete booking pilot remain open:

```text
.github/
├── copilot-instructions.md
├── agents/
│   ├── architect.agent.md
│   ├── test-author.agent.md
│   ├── coder.agent.md
│   └── verifier.agent.md
# .github/instructions/*.instructions.md may be added for path-specific exceptions only
docs/
├── agentic_workflows/
│   ├── GOVERNANCE.md
│   ├── INDEX.md
│   ├── workable_implementation.md
│   ├── retrofit_existing_features.md
│   ├── spec_format.md
│   ├── testing_strategy.md
│   ├── orchestration.md
│   └── story_breakdown.md
├── FEATURE_INVENTORY.md
├── specs/
│   └── <epic>/<feature>/<story>.md
└── test_designs/                          # mirrors docs/specs/
tests/
├── unit/<feature>/
├── functions/<feature>/
├── frontend/<feature>/
├── integration/<feature>/
├── api/<feature>/
└── e2e/<feature>/
scripts/
└── check-test-designs.mjs
```

Medora organizes tests **by layer**, with the feature nested inside: `tests/unit/<feature>/`, `tests/functions/<feature>/`, `tests/frontend/<feature>/`, `tests/integration/<feature>/`, `tests/api/<feature>/`, and `tests/e2e/<feature>/` (see [testing_strategy.md](./testing_strategy.md)). Detailed test cases are stored separately from behavior specs in a mirrored `docs/test_designs/` tree (see [spec_format.md](./spec_format.md)).

## Adoption steps

### 1. Use the configured testing foundation

Medora has Vitest for function/frontend tests, Playwright projects for API/E2E, and a dependency-free Test Design checker. Use the commands documented in [testing_strategy.md](./testing_strategy.md):

- `pnpm test` runs the configured unit/function/frontend Vitest suites (`pnpm test:unit` and `pnpm test:frontend` run subsets).
- `pnpm test:design` runs static AST validation of story/Test Design links, 7-column schema, polarity, single-owner E2E traceability, `paths` existence, and contract freshness.
- `pnpm test:integration`, `pnpm test:api`, and `pnpm test:e2e` run against local Supabase (`supabase start`) or an isolated test Supabase project with `EMAIL_TRANSPORT=sink`.
- CI runs the fast `check` job (Test Design consistency, lint, Vitest, and build) on pull requests and pushes to `main`, plus an opt-in `db-integration-e2e` job on `workflow_dispatch` or when `vars.ENABLE_SUPABASE_CI == '1'`.

Do not copy the example's `pytest` or `php artisan` commands into this TypeScript/Next.js repo. Do not claim that `pnpm lint` or `pnpm build` substitutes for behavioral tests. Keep API/E2E work explicitly blocked until required external-service isolation and credentials are available.

### 2. Use repository-wide guidance

The existing `.github/copilot-instructions.md` states stable rules that apply across Medora, including:

- Use pnpm and follow the scripts and dependencies declared in `package.json`.
- Preserve the existing Next.js conventions and read the applicable Next.js documentation as directed by `AGENTS.md` before changing application code.
- Keep changes within the requested feature; do not modify unrelated routes, modules, or migrations.
- Require the Verifier to report the exact commands run and their outcomes, including failures.

Put rules that apply across features here or in the canonical workflow statutes. Use path-scoped instruction files only for concrete exceptions or additional constraints that should load automatically for matching paths; avoid copying shared rules into them.

### 3. Add path-scoped instructions only when needed

Do not create a scoped instruction just because a feature is being worked on. If a feature has a genuine path-specific rule not covered by the repository instructions or statutes, add an `.instructions.md` with an `applyTo` glob limited to the affected paths. Keep it focused on the exception; the inventory, approved spec, and `testing_strategy.md` define normal feature paths and test commands.

When an exception file exists, include or open matching source/test files and check Copilot's References to confirm it was used. Merely mentioning a folder in prose should not be treated as proof that the matching instruction loaded. The file is optional; the shared workflow must remain usable without it.

### 4. Use the four shared agent roles

The four `.agent.md` profiles in `.github/agents/` are shared across features. Keep their instructions generic; the canonical `testing_strategy.md` provides test locations and commands, while scoped instructions only add genuine path-specific exceptions:

| Role | Primary output | Boundary | `tools` to enforce it |
|---|---|---|---|
| Architect | A focused story spec with behavior, acceptance criteria, affected paths, risks, and a test plan, saved at the canonical epic/feature/story path | Edits only `docs/specs/`; never implements | `read`, `search`, `edit` |
| Test Author | Detailed Test Design, then tests derived from the approved story spec | Edits `docs/test_designs/` and `tests/`; never edits the story spec or production | `read`, `search`, `edit`, `execute` |
| Coder | The smallest production change that satisfies the tests and spec | Does not rewrite tests just to make implementation pass | `read`, `search`, `edit`, `execute` |
| Verifier | Test, lint, build, and scope results with exact commands and outcomes | Read-only report; fixes nothing while verifying | `read`, `search`, `execute` |

Enforce what each role is *capable* of through the `tools` frontmatter property, not instructions alone. VS Code's documentation warns that a "do not edit" instruction is not a permission boundary; omitting `edit` from the Verifier (and `execute` from the Architect) is what actually constrains it. Where the agent edits remains instruction-based, so keep location rules in the role prompt and use scoped instructions only for genuine path-specific exceptions. Use the VS Code agent picker to select the role you want: path instructions do not select an agent or run the phases.

The same four profiles also serve the retrofit loop for existing features. The behavioral deltas — as-is specs and characterization tests that must pass instead of fail — are defined in [retrofit_existing_features.md](./retrofit_existing_features.md) and are carried by the prompt and handoff label, not by duplicate agent files.

### 5. Connect the phases with human-approved handoffs

The `handoffs` property in each `.agent.md` file is the mechanism that turns four separate roles into one agentic loop. When a phase completes, VS Code shows a handoff button that switches to the next agent, carrying the conversation context and a pre-filled prompt. With `send: false`, nothing is submitted until you review the previous phase's output and send it yourself — that pause is the human-in-the-loop gate.

```yaml
# .github/agents/architect.agent.md (excerpt)
handoffs:
  - label: Draft Failing Test Design
    agent: test-author
    prompt: Create the linked Test Design companion for the approved story spec above. Cover applicable test layers and map detailed cases to B IDs. Leave review_status as draft, do not write test code yet, and stop for human review.
    send: false
```

Chain Architect → Test Author → Coder → Verifier this way, keeping `send: false` on every handoff (`send: true` would auto-submit the next prompt and remove the human gate). Hold these checkpoints:

- **Gate 1 — approve the story spec** before handing off to Test Author. Confirm the Architect completed the tiered pre-Gate-1 review ([O13](./orchestration.md#upstream-vs-downstream-review-tiering-o13)): 1 combined `Neon (High)` read-only reviewer using isolated sequential passes (Security/Tenancy → Domain → UX, explicit verdict per pass; optional max 2-way split on rare security+UI mega-specs) for substantive specs, or inline self-check for minor clarifications/typos, with Critical/High findings resolved. The behavior contract is durable; the Test Author does not edit it.
- **Gate 2 — approve the detailed Test Design** before test code is written. Confirm the Test Author completed the tiered pre-Gate-2 review ([O13](./orchestration.md#upstream-vs-downstream-review-tiering-o13)): 1 combined `Neon (Medium)` read-only reviewer using isolated sequential passes (SDET → UX, explicit verdict per pass) plus `pnpm test:design` for substantive Test Designs, or inline self-check for minor fixes. Verify each behavior maps to atomic `OK`/`NG` test cases or an explicit approved exclusion, and check applicable E2E/CRUD cases against [T1–T10](./testing_strategy.md#e2e-journey-design) (`T4` retired).
- **Gate 3 — approve the tests** before handing off to Coder. Confirm IDs match and forward tests fail for the right reason, not because of a broken harness.
- **Gate 4 — approve the implementation** before handing off to Verifier. Under [O14](./orchestration.md#supervisorworker-architecture-o14), `Neon` plans and reviews while a single sequential `Helium (Medium)` worker edits code and runs focused tests (2-failure circuit breaker).
- **Gate 5 — approve the verification report** before merging.

Treat files as the loop's durable state: the story spec at the canonical epic/feature/story path, the test files, and the Verifier's report survive even if the chat is closed. The conversation context a handoff carries is a convenience, not the record. Per [O15](./orchestration.md#context--read-budget-hygiene-o15), reset the session or run `/compact` at gate boundaries (Gate 1 → Gate 2 → Implementation → Verification).

Two platform limits to plan around: custom-agent handoffs currently work only in VS Code's **Local** harness, and the Copilot cloud agent on GitHub.com ignores the `handoffs` property. In cloud sessions, run the same four roles by selecting each agent manually at each gate.

### 6. Run a small booking pilot (forward loop on a retrofitted spec)

Because the booking features already exist, run the retrofit pilot from [retrofit_existing_features.md](./retrofit_existing_features.md) first; its as-is spec and green characterization tests become the baseline. This pilot is then the **forward loop acting on that retrofitted spec**: the Architect edits the existing spec (the diff is the change request) rather than writing a new one.

1. Ask Architect to analyze one concrete booking change. If the story already has a retrofitted spec, ask it to update that spec first — the spec diff is the change request. Include relevant booking files in context and keep the spec at its canonical epic/feature/story path.
2. Review and approve the story spec at Gate 1.
3. Ask Test Author to draft the linked Test Design. Review its cases and approve it at Gate 2 before asking for test code.
4. Ask Test Author to add focused tests using the configured runner and include `<story-id>:<T-id>` markers. A failing test is an expected red-phase result; do not require a production stub that returns `null`, throws `NotImplementedError`, or otherwise changes production behavior only to satisfy the test harness.
5. Ask Coder to implement the behavior without expanding the scope, running only focused tests during inner edit loops (`O14`, `O15`).
6. Ask Verifier (`Helium Medium`) to run `pnpm test:design`, focused tests, the selected booking regression command, and applicable lint/build checks in one final pass (`O13`, `O15`). Have it list any command it could not run and why.
7. Inspect the changed-file list and Copilot References. Confirm that any applicable path-scoped exception was applied, if one exists, and unrelated feature areas were not changed.

Add another scoped instruction only when the pilot reveals a concrete feature-specific rule that cannot be handled by the shared guidance.

## Acceptance checklist

- [ ] The configured test commands and Test Design consistency check pass for the feature being worked on; any unavailable external-service setup is explicitly reported.
- [ ] The four shared agents each have a clear role and file-edit boundary.
- [ ] Shared rules are stated once in repository instructions or the canonical statutes.
- [ ] Any scoped instruction is justified by a unique path-specific constraint, has a matching `applyTo` glob, and does not duplicate shared rules.
- [ ] When a scoped instruction exists, a request using matching files shows it in Copilot's References; the workflow still works for paths with no scoped instruction.
- [ ] Each agent's `tools` list enforces its boundary (in particular, the Verifier has no `edit` tool and the Architect has no `execute` tool).
- [ ] Every handoff uses `send: false`, and all five human gates were exercised in the Local harness.
- [ ] The booking pilot completes with a reviewed spec, focused test, implementation, and reported verification.
- [ ] No production stubs or unrelated feature changes were introduced solely to make the workflow run.
- [ ] Existing `AGENTS.md` guidance remains intact.

## Verified behavior and references

The repository observations above were checked against this checkout on 2026-11-30, particularly `package.json`, `AGENTS.md`, and the `app/`, `components/`, `lib/`, and `supabase/migrations/` trees.

The Copilot-specific parts of this guide follow the official documentation:

- [Add repository instructions in your IDE](https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/customize-copilot/configure-custom-instructions/add-repository-instructions-in-your-ide?tool=vscode) documents `.github/copilot-instructions.md`, `.github/instructions/*.instructions.md`, `applyTo` globs, comma-separated patterns, and automatic use of instructions for requests in the context of matching files.
- [Use custom agents in your IDE](https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/use-copilot-agents/use-custom-agents?tool=vscode) documents workspace custom agents in `.github/agents/`, `.agent.md` profiles, and selecting custom agents from the VS Code agents dropdown.
- [Custom agents in VS Code](https://code.visualstudio.com/docs/copilot/customization/custom-agents) documents the `handoffs` property and `send: false` review-before-send behavior, warns that instructions alone are not a permission boundary (use `tools`), and notes that custom-agent handoffs are supported only in the Local harness.
- [Custom agents configuration](https://docs.github.com/en/copilot/reference/custom-agents-configuration) documents the `tools` property and tool aliases (`read`, `search`, `edit`, `execute`), and notes that `handoffs` is ignored by the Copilot cloud agent on GitHub.com.

The proposed feature boundaries, test setup, role boundaries, and pilot procedure are recommendations for this repository; they are not existing project conventions or automatic Copilot guarantees.

## Adoption status

| Gap | State |
|---|---|
| 1. Test runner configured | **Done 2026-12-15.** Vitest 3.2.7 (`test`, `test:unit`, `test:frontend`, `test:integration`) and Playwright 1.65 (`test:api`, `test:e2e`) configured across all six canonical layers. |
| 2. Agents load in VS Code | **Done 2026-12-15.** All four `.agent.md` profiles load with repaired `coder.agent.md` frontmatter and `agent` tool enabled on Architect/Verifier; `AGENTS.md` surfaces cross-agent rules outside Next.js CLI blocks. |
| 3. Supabase/email isolation strategy | **Done 2026-12-15.** Local Supabase (`supabase start`) + ephemeral `test.extend` fixtures (`T9`) + `EMAIL_TRANSPORT=sink` (`lib/email/providers/gmail.ts`) + `playwright.config.ts` anon-key alignment and `GMAIL_REFRESH_TOKEN` stripping. |
| 4. CI | **Done 2026-12-15.** `.github/workflows/ci.yml` runs fast `check` (`test:design`, `lint`, `test`, `build`) on PRs/pushes to `main`, plus conditional `db-integration-e2e` job on `workflow_dispatch` or `vars.ENABLE_SUPABASE_CI == '1'`. |
| 5. Bookings pilot | **In progress.** Epic 1 (12 stories) retrofitted and aligned to the multi-service schema and atomic 6-layer Test Design standard; forward-loop change pilot remains to exercise Gate 4. |
| 6. Path-scoped instruction exceptions | **Optional.** Add only when a feature has unique rules that need automatic path-based activation. |
| 7. All-layer test evidence collection | **Done 2026-12-18.** Amended `T10` so all default test commands emit evidence/reports under `test-evidence-pilot/`: Vitest (`vitest.config.mts`, `vitest.integration.config.mts`) writes JSON, JUnit XML, and HTML reports via `tests/reporters/html-evidence-reporter.ts`, while `pnpm test:api` and `pnpm test:e2e` (`playwright.config.ts`) write JSON, HTML reports, and E2E per-interaction full-page PNGs + `trace.zip` via `tests/e2e/fixtures/medora.fixture.ts` + `evidence.ts`, enforced statically by `pnpm test:design`. |
