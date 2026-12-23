# Orchestration — parallel fan-out inside the sequential HITL loop

> **Layer:** Statute (prefix `O`). Governed by [GOVERNANCE.md](./GOVERNANCE.md); indexed in [INDEX.md](./INDEX.md). Amendments follow `G5–G9`.

Defines where agents may parallelize work with subagents, how subagent output is isolated and merged, and the limits on recursion. The sequential human-in-the-loop backbone (Architect → Test Author → Coder → Verifier, with `send: false` gates) is unchanged; this statute governs parallelism *within* a phase, never across gates.

## Model (O1–O2)

- **O1** The phase pipeline stays sequential and human-gated. Parallelism is allowed **only inside a single phase**, as fan-out/fan-in: one top-level phase agent spawns bounded subagents, they return results, and the top-level agent merges them into that phase's single deliverable.
- **O2** A human gate always separates merged output from the next phase. Subagent results are an internal step toward a deliverable, never a deliverable themselves — the human reviews the *merged* spec/report, not raw subagent chatter.

## Platform reality (O3)

- **O3** Custom subagents are configured with the `agents` frontmatter field plus the `agent` tool, and are **Local-harness only** — the same harness the `send: false` handoffs already require. In the Copilot cloud harness, fan-out is unavailable; the top-level agent does the whole phase sequentially instead.

## Design-spec fan-out (Architect) (O4–O6)

- **O4** During design-spec creation, the Architect **may** decompose research into independent subtasks (e.g., one per module, route group, or concern) and spawn one research subagent per subtask **in parallel**, provided the subtasks do not depend on each other's results.
- **O5** Each research subagent is **read-only on production code** (`read`, `search` only). Any notes it needs to persist go to its own **temporary directory** under `docs/specs/.scratch/<feature>/<subtask-slug>/`. Research subagents never edit the spec, tests, production code, or each other's scratch dirs. For the explicitly requested [S1 Epic 1 diagram rollout](./spec_format.md#mermaid-diagram-pilot) only, a story-editing subagent may edit its one assigned story spec and must verify the resulting diagrams against source; it may not edit any other file.
- **O6** The top-level Architect reads the returned findings and scratch notes, **summarizes/merges** them, resolves conflicts, and writes the final spec itself at the canonical epic/feature/story path defined in [spec_format.md](./spec_format.md). For the `S1` Epic 1 diagram rollout only, the top-level owner instead merges and reviews the isolated story edits and their source-verification reports. Every behavior row still cites real source files (per `spec_format`), not scratch paths. Scratch dirs are deleted by the Architect after the spec is approved (or marked for deletion in the handoff note).

## Allowed fan-out by phase (O7)

- **O7**

| Phase | Parallel fan-out | Subagent capability | Merge owner |
|---|---|---|---|
| Architect (design spec) | ✅ encouraged for multi-module features; ✅ tiered pre-Gate-1 review (`O13`) | read-only research (`Helium Low` per `O11`/`O14`); 1 combined sequential-pass `Neon (High)` read-only reviewer for substantive specs (or max 2-way split on rare security+UI mega-specs per `O13`); isolated story edits only for the `S1` Epic 1 diagram rollout (O5–O6) | Architect |
| Verifier | ✅ allowed | read-only compliance & alignment review (`Helium Medium` per `O13`/`O14`) | Verifier |
| Test Author | ✅ tiered pre-Gate-2 review (`O13`); ⚠️ rare for test authoring | 1 combined `Neon (Medium)` read-only reviewer for substantive Test Designs; independent, non-overlapping test files only (`Helium Medium` worker per `O14`) | Test Author |
| Coder (implementation) | ❌ no parallel writers (`O8`/`O9`); ✅ single-writer Supervisor–Worker (`O14`) | `Neon` plans → 1 `Helium (Medium)` worker executes sequentially; never parallel prod-code writers | Neon Supervisor |

Rationale: research and review are read-only and safe to parallelize; implementation is edit-heavy and parallel edits to a shared tree can collide ("separate contexts don't guarantee separate files"). Coder allows only a single sequential `Helium` worker under a `Neon` Supervisor (`O14`).

## File isolation (O8–O9)

- **O8** Parallel subagents must not write to overlapping paths. Read-only fan-out needs no isolation; fan-out that writes does so only into per-subagent scratch dirs, except for the one-spec-per-subagent `S1` Epic 1 diagram rollout (O5–O6).
- **O9** Parallel edits to production code are out of scope for this workflow. If ever needed, they require separate git worktrees per subagent and explicit human approval — and are prohibited by default (O7).

## Recursion limits (O10–O11)

- **O10** Fan-out depth is capped at **one level**: a top-level phase agent may spawn subagents, but subagents must not spawn further subagents. No recursive divide-and-conquer trees.
- **O11** **Mandatory model/effort tiering (cost bound):** Each subagent makes its own model requests, so fan out only when subtasks are genuinely independent and the merge adds value. Route work by tier:
  - Read-only research, file audits, mechanical checks → **Helium (Low)** (bare minimum subagents, default 1).
  - Routine implementation, test authoring, and verification runs → **Helium (Medium)**.
  - Planning, architecture, upstream reviews, and complex debugging → **Neon** (per `O13`/`O14`).

## Traceability (O12)

- **O12** When fan-out is used, the merged deliverable notes it in one line — e.g., the spec's Overview or the Verification scope records "merged from N research subagents (modules: …)". Raw subagent output is ephemeral; the durable record is the merged, human-approved artifact.

## Upstream vs. downstream review tiering (O13)

- **O13** Reviews are tiered by artifact layer so upstream decisions get deep scrutiny without paying for redundant downstream re-reviews. Resolve any Critical or High findings before presenting an artifact for human approval:
  - **Upstream Specs (`docs/specs/**` — Gate 1):**
    - *Substantive changes* (new Epics/Features/Stories, or contract/security/state edits) → **1 combined Neon (High)** read-only reviewer reading only the target spec and directly relevant source code — never full statutes. Mandate **isolated sequential passes** inside the reviewer prompt: complete **Pass 1: Security & Tenancy (adversarial)** before **Pass 2: Domain & Architecture**, then **Pass 3: UX & States**, requiring an explicit verdict per pass (so UX nitpicks cannot crowd out security checks).
    - *Rare mega-spec 2-way split escape hatch:* If a single epic combines both heavy security/tenancy (e.g., RBAC/RLS/billing) and a complex multi-screen UI, split into **at most 2** read-only reviewers — `Neon (High)` for Security/Domain + `Helium (High)` (or `Neon Medium`) for UX — instead of 3 parallel `Neon (High)` agents.
    - *Minor clarifications or typos* → inline self-check (**0 subagents**).
  - **Test Designs (`docs/test_designs/**` — Gate 2):**
    - *Substantive Test Designs* → **1 combined Neon (Medium)** read-only reviewer plus `pnpm test:design`, using **isolated sequential passes** with an explicit verdict per pass: **Pass 1: SDET** (`T1–T10`, layer allocation, atomic polarity `T5`, budget `T6`, traceability `T7`, CRUD + `NG-Auth`/`NG-Tenant` `T8`, isolation `T9`, evidence `T10`) before **Pass 2: UX** (user actions, states, accessible semantics when UI/E2E are in scope).
    - *Minor fixes* → inline self-check (**0 subagents**).
  - **Downstream Artifacts (app code, test code, bug fixes):** No architectural/UX re-review. They undergo **compliance & alignment verification** via a **Helium (Medium)** Verifier checking: (1) diff alignment against the corresponding/affected upstream spec & Test Design, (2) Medora hard invariants (`createSupabaseAdmin()` tenant scoping, `T8` `NG-Auth`/`NG-Tenant`, `Asia/Manila`, `cacheComponents`), and (3) automated test/lint/build pass.
  - **Spec-drift escalation:** If a downstream fix reveals a missing or broken upstream requirement, escalate to an upstream spec edit (triggering upstream review) rather than silently drifting.
  - Reviewers use `read` and `search` only — they never edit specs, Test Designs, or code. When a reviewer subagent runs, record a one-line note (tier/reviewer consulted and confirmation that Critical/High findings were resolved) per `O12`.

## Supervisor–Worker architecture (O14)

- **O14** Use a single-writer **Supervisor–Worker** split to concentrate reasoning spend on planning and review while delegating execution cleanly:
  - **Supervisor (`Neon`):** Defaults to **Neon (Medium)** for planning, architecture, and reviewing compact worker outputs (**Neon High** for complex epics/architecture). Avoids bulk file reading and repetitive edit/test loops.
  - **Worker (`Helium`):** Uses **Helium (Low)** for codebase research and file reads (returning compact summaries) and **Helium (Medium)** for sequential code/test edits and verification runs.
  - **Circuit breaker:** If a `Helium` worker fails on the **same error 2 times**, stop retrying and escalate a concise failure brief (failing assertion + minimal context) to the `Neon` Supervisor.

## Context & read-budget hygiene (O15)

- **O15** Keep context small across every phase:
  - Read large statutes/specs (`testing_strategy.md`, `spec_format.md`, `workable_implementation.md`) by specific heading or line range — never full 20+ KB files unless amending them.
  - Reset the session or run `/compact` at V-Model gate boundaries (Gate 1 → Gate 2 → Implementation → Verification).
  - Run focused test files during inner edit loops; defer full regression + `pnpm lint` + `pnpm build` to a single final Verifier pass.
  - Keep command/diff summaries terse (quote only failing assertions/lines, not raw stdout dumps).
  - Never load raw `test-evidence-pilot/` HTML/JSON/screenshot artifacts into LLM context unless explicitly debugging a visual failure.

## Agent Skills delivery (O16)

- **O16** Recurring procedures are delivered as portable Agent Skills so agents load only what the current task needs:
  - **Canonical location:** `.agents/skills/<name>/SKILL.md` (Antigravity, Codex). Generated copies in `.claude/skills/` (Claude Code; also read by GitHub Copilot) and `.github/skills/` (GitHub Copilot) are produced by `pnpm skills:sync` and never hand-edited. `CLAUDE.md` imports `AGENTS.md` for Claude Code.
  - **Portable format:** frontmatter contains only `name` (matching the folder) and `description`; bodies stay under 200 lines; detail lives in `templates/`, `references/`, or `scripts/`.
  - **Statutes remain authoritative (`G3`):** each skill condenses statute rules and lists the exact statute headings it derives from under `## Sources`. On conflict the statute wins; amend the statute first, then the skill (`G7`).
  - **Deterministic checks over reading:** where a rule can be checked mechanically, the skill bundles a zero-dependency Node script (e.g. `check-test-files`, `check-tenancy`, `summarize-results`, `new-spec`) whose terse output replaces reading files or raw reports (`O15`).
  - **Freshness gate:** `scripts/check-skills.mjs`, run by `pnpm test:design`, fails on non-portable frontmatter, missing source headings, missing referenced scripts, or mirror drift.

## Amendment record — 2026-12-21 (Agent Skills, O16)

- **Rules affected:** Added `O16` in [orchestration.md](./orchestration.md); coordinated with [INDEX.md](./INDEX.md) (human-approved per `G6`), [AGENTS.md](../../AGENTS.md), [.github/copilot-instructions.md](../../.github/copilot-instructions.md), all four `.github/agents/*.agent.md` profiles, new [CLAUDE.md](../../CLAUDE.md), `.agents/skills/medora-*`, and `package.json` (`test:design`, `skills:sync`, `skills:check`) under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Cut per-turn and per-gate token spend by moving procedures from always-loaded rules and full statute reads into on-demand skills that work across GitHub Copilot, Antigravity, Claude Code, and Codex, and by replacing manual inspection with bundled deterministic scripts.
- **Impact:** `AGENTS.md` keeps hard invariants (governance, stack, tenancy, domain/isolation, `T5`, `T11`) and points to skills for `T10`/`O13–O15` procedure. `O13–O15`, human gates (`send: false`), and canonical statuses are unchanged. `GOVERNANCE.md` `G1`/`G4` updated with human approval (`G6`) to include `.agents/skills/` (and mirrors) and `CLAUDE.md` in the Operational layer.

## Amendment record — 2026-12-19 (Cost optimization, Supervisor–Worker, O13–O15)

- **Rules affected:** Amended `O7`, `O11`, and `O13`, and added `O14` and `O15` in [orchestration.md](./orchestration.md); coordinated with [INDEX.md](./INDEX.md), [workable_implementation.md](./workable_implementation.md), [AGENTS.md](../../AGENTS.md), [.github/copilot-instructions.md](../../.github/copilot-instructions.md), and all four `.github/agents/*.agent.md` profiles under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Reduce token and latency spend by consolidating pre-gate reviews into single combined `Neon` reviewers, mandating `Neon`/`Helium` model-effort tiering, introducing a single-writer Supervisor–Worker model with a 2-failure circuit breaker, and bounding context reads.
- **Impact:** Human gates (`send: false`), `O8`/`O9` no-parallel-production-writer rules, `S1`/`S2` diagram requirements, and canonical statuses remain unchanged.

## Amendment record — 2026-12-18 (Specialist pre-gate reviews, O13)

- **Rules affected:** Amended `O7` and added `O13` in [orchestration.md](./orchestration.md); coordinated with [workable_implementation.md](./workable_implementation.md), [retrofit_existing_features.md](./retrofit_existing_features.md), [.github/agents/architect.agent.md](../../.github/agents/architect.agent.md), [.github/agents/test-author.agent.md](../../.github/agents/test-author.agent.md), and [AGENTS.md](../../AGENTS.md) under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Institutionalize specialized agent reviews (such as UX Expert and Software Quality / SDET Reviewer) as mandatory pre-gate quality checks when drafting story design specs (before Gate 1) and Test Design companions (before Gate 2).
- **Impact:** Architect and Test Author run read-only specialist reviews and resolve Critical/High issues before human approval at Gate 1 and Gate 2; `test-author.agent.md` gains the `agent` tool for Local-harness fan-out. Human gates (`send: false`), file-edit boundaries, and canonical statuses remain unchanged.

## Amendment record — 2026-12-02

- **Rules affected:** `O5–O8` and [S1](./spec_format.md#mermaid-diagram-pilot), under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Permit the explicitly requested parallel Epic 1 diagram rollout while verifying each story against source.
- **Impact:** The Architect instruction references this bounded exception; only assigned Epic 1 story specs may be edited in parallel. Production files, test artifacts, human gates, and all other fan-out rules remain unchanged.
- **Consistency check:** PASS: governed links and fragments, rule references, canonical statuses, and the Architect/spec-format references were checked; `pnpm test:design` passed and all 24 Epic 1 Mermaid blocks parsed. The rollout used eleven isolated story editors and twelve read-only source reviewers; the Epic 1 diagrams were approved by the human reviewer on 2026-12-03.
