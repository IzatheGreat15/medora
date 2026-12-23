# Governance — the rule for making rules

This is the supreme authority for `docs/agentic_workflows/`, `.github/agents/`, `.github/instructions/`, `.agents/skills/` (canonical Agent Skills; mirrors `.claude/skills/`, `.github/skills/`), `CLAUDE.md`, `AGENTS.md` (project section outside Next.js CLI blocks), `docs/specs/`, `docs/test_designs/`, and `docs/FEATURE_INVENTORY.md`. It defines how any rule in those places is created, changed, or removed. When documents conflict, resolution order is: **GOVERNANCE → INDEX → the specific statute (workflow / spec format / testing / orchestration / story breakdown) → agents & instructions.**

> Traceability: every normative rule has a stable ID `G<n>`. Other documents cite these as `G1`, `G2`, … IDs are never reused.

## 1. Authority & scope (G1–G3)

- **G1** This file governs the constitution and all six statutes in `docs/agentic_workflows/` (`workable_implementation.md`, `retrofit_existing_features.md`, `spec_format.md`, `testing_strategy.md`, `orchestration.md`, `story_breakdown.md`), the agents in `.github/agents/`, the scoped instructions in `.github/instructions/`, canonical Agent Skills in `.agents/skills/` (and generated mirrors in `.claude/skills/`, `.github/skills/`), `CLAUDE.md`, the Medora project section of `AGENTS.md`, `docs/FEATURE_INVENTORY.md`, specs under `docs/specs/`, and Test Design companions under `docs/test_designs/`.
- **G2** A change to any governed file must comply with the amendment process in section 3.
- **G3** Precedence on conflict: GOVERNANCE → INDEX → statute → agent/instruction. Lower layers may narrow a rule, never contradict a higher one.

## 2. The rule hierarchy (G4)

- **G4** Governed files form four layers, in descending authority. Changes flow downward only.

| Layer | File(s) | Role | Change authority |
|---|---|---|---|
| Constitution | `GOVERNANCE.md`, `INDEX.md` | Meta-rules + directory | Human only |
| Statutes | `workable_implementation.md`, `retrofit_existing_features.md`, `spec_format.md`, `testing_strategy.md`, `orchestration.md`, `story_breakdown.md` | Domain rules | Human, via amendment |
| Operational | `AGENTS.md` (project section), `CLAUDE.md`, `.github/copilot-instructions.md`, `.github/agents/*.agent.md`, `.github/instructions/*.instructions.md`, `.agents/skills/` (mirrors: `.claude/skills/`, `.github/skills/`) | Enforcement/context for AI | Human, via amendment |
| Records | `docs/FEATURE_INVENTORY.md`, `docs/specs/**`, `docs/test_designs/**` | Per-feature/story instances | Agents, per the loops |

## 3. Amendment process (G5–G9)

- **G5** Every change to a governed file is proposed as an edit that states: the rule ID(s) affected, the reason, and the impact on other layers.
- **G6** Changes to GOVERNANCE or INDEX require explicit human approval before applying. There is no agent handoff for amending the constitution.
- **G7** A change to a statute or operational file must be reflected in any layer that references it in the same commit (no dangling references).
- **G8** New rule IDs take the next unused number in their prefix (`G`, `W`, `R`, `S`, `T`, `O`, `SB`). Retired rules stay as tombstones (`G7 — retired, superseded by G9`; `T4 — retired, superseded by T7`); IDs are never reused.
- **G9** After an amendment, run the consistency check (section 5) and record the result in the relevant spec's Verification section or the amendment note.

## 4. Traceability (G10–G12)

- **G10** Documents cite each other by rule ID and relative link, not by paraphrase. Example: "per `G6`, this needs human approval."
- **G11** The spec format's story-scoped `R/B/T/V` IDs (scoped inside an inventory `S#` story, e.g., `S1.1.1:T9`) are the instance-level trace; governance IDs (`G`, `W`, `R`, `S`, `T`, `O`, `SB`) are the rule-level trace; inventory IDs (`E#`, `F#`, `S#`) are the capability trace. Keep these namespaces distinct and always cite rule-level IDs with their statute link so they cannot be confused with story-scoped `R/B/T/V` IDs.
- **G12** The catalog `docs/specs/README.md` is the live index of feature records; `INDEX.md` is the live index of rules.

## 5. Consistency check (G13)

- **G13** Before considering any amendment done, verify: (a) all relative links resolve; (b) no rule ID is referenced but undefined; (c) status/type vocabulary matches the canonical sets in the statutes; (d) agents/tools/instructions still match the statutes they enforce.

## 6. Canonical vocabularies (G14)

- **G14** The single source of truth for shared vocabularies lives in the statutes: spec `status` and traceability IDs in `spec_format.md`; test types and commands in `testing_strategy.md`; loop/gate definitions in the two workflow guides; subagent fan-out rules in `orchestration.md`; feature archetypes and story-sizing in `story_breakdown.md`. Other files reference, not redefine.
