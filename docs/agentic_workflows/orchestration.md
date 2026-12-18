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
| Architect (design spec) | ✅ encouraged for multi-module features; ✅ required pre-Gate-1 specialist review (`O13`) | read-only research → scratch; read-only specialist review; isolated story edits only for the `S1` Epic 1 diagram rollout (O5–O6) | Architect |
| Verifier | ✅ allowed | read-only review (correctness / coverage / scope) | Verifier |
| Test Author | ✅ required pre-Gate-2 specialist review (`O13`); ⚠️ rare for test authoring | read-only specialist review on Test Designs; independent, non-overlapping test files only | Test Author |
| Coder (implementation) | ❌ no | — | — |

Rationale: research and review are read-only and safe to parallelize; implementation is edit-heavy and subagent edits to a shared tree can collide ("separate contexts don't guarantee separate files"). Coder stays single-threaded.

## File isolation (O8–O9)

- **O8** Parallel subagents must not write to overlapping paths. Read-only fan-out needs no isolation; fan-out that writes does so only into per-subagent scratch dirs, except for the one-spec-per-subagent `S1` Epic 1 diagram rollout (O5–O6).
- **O9** Parallel edits to production code are out of scope for this workflow. If ever needed, they require separate git worktrees per subagent and explicit human approval — and are prohibited by default (O7).

## Recursion limits (O10–O11)

- **O10** Fan-out depth is capped at **one level**: a top-level phase agent may spawn subagents, but subagents must not spawn further subagents. No recursive divide-and-conquer trees.
- **O11** Parallel fan-out is bounded by cost: each subagent makes its own model requests, so a smaller main context does not mean lower total usage. Fan out only when subtasks are genuinely independent and the merge adds value, and prefer lightweight/non-Carbon models for subagents where configurable.

## Traceability (O12)

- **O12** When fan-out is used, the merged deliverable notes it in one line — e.g., the spec's Overview or the Verification scope records "merged from N research subagents (modules: …)". Raw subagent output is ephemeral; the durable record is the merged, human-approved artifact.

## Specialist pre-gate review (O13)

- **O13** Before submitting a **story spec / design doc** (`docs/specs/**`) for human **Gate 1** approval or a **Test Design companion** (`docs/test_designs/**`) for human **Gate 2** approval, the owning phase agent MUST run a **read-only specialist review pass** (parallel read-only subagents in the Local harness, or sequential specialist self-review where subagent fan-out is unavailable per `O3`) and resolve any Critical or High findings before presenting the artifact for human approval:
  - **Pre-Gate-1 (Architect — `docs/specs/**`):** Engage specialists matching the feature's risk surface — e.g., **UX Expert** for user-facing journeys, wizard/form steps, error/empty states, and accessibility; **Security / Tenant Reviewer** for auth, RBAC, `clinic_id` isolation, and `createSupabaseAdmin()` boundaries; **Domain / Architecture Reviewer** for state machines, async side effects, and `Asia/Manila` date/time rules.
  - **Pre-Gate-2 (Test Author — `docs/test_designs/**`):** Engage a **Software Quality / SDET Reviewer** (verifying 6-layer allocation, atomic polarity `T5`, feature-scoped E2E budget `T6`, single-owner traceability `T7`, CRUD persistence and `NG-Auth`/`NG-Tenant` coverage `T8`, ephemeral isolation `T9`, and evidence readiness `T10`) plus a **UX Expert** whenever UI or E2E journeys are in scope (verifying every relevant user action, state, and accessible semantic is covered without superfluous or brittle cases).
  - Specialist reviewers use `read` and `search` only — they never edit specs, Test Designs, or code. The owning agent records a one-line specialist review note (specialists consulted and confirmation that Critical/High findings were resolved) per `O12`.

## Amendment record — 2026-12-18 (Specialist pre-gate reviews, O13)

- **Rules affected:** Amended `O7` and added `O13` in [orchestration.md](./orchestration.md); coordinated with [workable_implementation.md](./workable_implementation.md), [retrofit_existing_features.md](./retrofit_existing_features.md), [.github/agents/architect.agent.md](../../.github/agents/architect.agent.md), [.github/agents/test-author.agent.md](../../.github/agents/test-author.agent.md), and [AGENTS.md](../../AGENTS.md) under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Institutionalize specialized agent reviews (such as UX Expert and Software Quality / SDET Reviewer) as mandatory pre-gate quality checks when drafting story design specs (before Gate 1) and Test Design companions (before Gate 2).
- **Impact:** Architect and Test Author run read-only specialist reviews and resolve Critical/High issues before human approval at Gate 1 and Gate 2; `test-author.agent.md` gains the `agent` tool for Local-harness fan-out. Human gates (`send: false`), file-edit boundaries, and canonical statuses remain unchanged.

## Amendment record — 2026-12-02

- **Rules affected:** `O5–O8` and [S1](./spec_format.md#mermaid-diagram-pilot), under [G5–G9](./GOVERNANCE.md#3-amendment-process-g5g9) and [G13](./GOVERNANCE.md#5-consistency-check-g13).
- **Reason:** Permit the explicitly requested parallel Epic 1 diagram rollout while verifying each story against source.
- **Impact:** The Architect instruction references this bounded exception; only assigned Epic 1 story specs may be edited in parallel. Production files, test artifacts, human gates, and all other fan-out rules remain unchanged.
- **Consistency check:** PASS: governed links and fragments, rule references, canonical statuses, and the Architect/spec-format references were checked; `pnpm test:design` passed and all 24 Epic 1 Mermaid blocks parsed. The rollout used eleven isolated story editors and twelve read-only source reviewers; the Epic 1 diagrams were approved by the human reviewer on 2026-12-03.
