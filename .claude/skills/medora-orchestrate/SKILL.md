---
name: medora-orchestrate
description: Use when planning multi-step or multi-agent Medora work, deciding whether to spawn reviewer/research subagents, choosing model/effort tiers, or managing context size across V-Model gates (Gate 1 spec → Gate 2 test design → implementation → verification).
---

# Medora orchestration (O13–O15)

## 1. Review tiering (O13) — decide before spawning anything
| Artifact | Change size | Reviewers | Passes (sequential, verdict each) |
|---|---|---|---|
| Spec `docs/specs/**` (Gate 1) | Substantive (new story, contract/security/state) | **1** read-only, high-effort planner model | Security & Tenancy (adversarial) → Domain & Architecture → UX & States |
| Spec | Rare mega-spec (heavy RBAC/RLS/billing **and** complex multi-screen UI) | max **2**: Security/Domain (high) + UX (medium/high) | as above, split |
| Spec / Test Design | Minor / typo | **0** — inline self-check | — |
| Test Design `docs/test_designs/**` (Gate 2) | Substantive | **1** read-only, medium-effort planner model + `pnpm test:design` | SDET (T1–T10) → UX |
| App code, test code, bug fix | any | **1** compliance check (medium worker model) | diff vs spec/Test Design · tenancy/T8/Asia-Manila/cacheComponents · tests/lint/build |

- Resolve Critical/High findings before human approval. Reviewers read only the target artifact + relevant source, never full statutes; they use read/search only.
- Record one line per review: tier, reviewer, "Critical/High resolved" (O12).
- Downstream fix exposing a broken requirement → escalate to a spec edit (upstream review), never silent drift.

## 2. Supervisor–Worker (O14)
- **Supervisor** (planner tier, e.g. Neon Medium; High for complex epics): plans, reviews compact worker outputs; avoids bulk reads and edit/test loops.
- **Worker** (executor tier, e.g. Helium Low for research, Medium for edits/tests): single sequential writer — never parallel production writers (O8/O9).
- **Circuit breaker:** same error twice → stop, send a concise brief (failing assertion + minimal context) to the supervisor.
- Tool-agnostic mapping: on Claude Code / Codex / Copilot use the platform's equivalent "planner" vs "fast" model; the tier, not the brand, is the rule.

## 3. Context hygiene (O15) — checklist
- [ ] Load the matching skill (`medora-spec`, `medora-test-design`, `medora-implement`, `medora-verify`, `medora-retrofit`) instead of reading statutes. Read a statute only by the heading the skill links.
- [ ] `/compact` or new session at each gate boundary.
- [ ] Inner loop: focused tests only; full regression + lint + build once at the end.
- [ ] Use skill scripts for deterministic checks (`check-test-files`, `check-tenancy`, `summarize-results`, `new-spec`) — read files only when a script flags them.
- [ ] Quote only failing lines; never paste raw stdout or `test-evidence-pilot/` artifacts.

## 4. Human gates
Gates are always human (`send: false`). Agents never set `review_status: approved` or skip a gate.

Statute wins on conflict; read only the linked heading.

## Sources
- docs/agentic_workflows/orchestration.md#Upstream vs. downstream review tiering (O13)
- docs/agentic_workflows/orchestration.md#Supervisor–Worker architecture (O14)
- docs/agentic_workflows/orchestration.md#Context & read-budget hygiene (O15)
- docs/agentic_workflows/orchestration.md#File isolation (O8–O9)
- docs/agentic_workflows/orchestration.md#Traceability (O12)
