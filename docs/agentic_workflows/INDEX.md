# Agentic workflows — constitution index

Read this first. It is the human- and AI-readable map of how Medora's agentic workflow is governed and where each rule lives. Authority and change control are defined in [GOVERNANCE.md](./GOVERNANCE.md).

## The documents

| Document | Layer | Prefix | What it governs |
|---|---|---|---|
| [GOVERNANCE.md](./GOVERNANCE.md) | Constitution | `G` | How rules are made/changed; precedence; amendment process |
| [workable_implementation.md](./workable_implementation.md) | Statute | `W` | The forward loop: roles, gates, adoption, status |
| [retrofit_existing_features.md](./retrofit_existing_features.md) | Statute | `R` | The retrofit loop for existing features |
| [spec_format.md](./spec_format.md) | Statute | `S` | Story specs, linked Test Design companions, `R/B/T/V` traceability, coverage and freshness rules |
| [testing_strategy.md](./testing_strategy.md) | Statute | `T` | The four test types, tools, isolation, commands |
| [orchestration.md](./orchestration.md) | Statute | `O` | Fan-out/isolation (`O1–O10`, `O12`), mandatory model tiering (`O11`), upstream/downstream review tiering (`O13`), Supervisor–Worker (`O14`), context hygiene (`O15`), Agent Skills delivery (`O16`) |
| [story_breakdown.md](./story_breakdown.md) | Statute | `SB` | Feature archetypes + story-sizing rules for small, traceable stories |

## Operational enforcement (AI-facing)

| File | Enforces | Statute |
|---|---|---|
| [AGENTS.md](../../AGENTS.md) | Cross-agent project rules (outside Next.js CLI blocks) | all |
| [.github/copilot-instructions.md](../../.github/copilot-instructions.md) | Repo-wide rules | all |
| [.github/agents/architect.agent.md](../../.github/agents/architect.agent.md) | Spec production | spec_format, workflows |
| [.github/agents/test-author.agent.md](../../.github/agents/test-author.agent.md) | Test authoring | testing_strategy, spec_format |
| [.github/agents/coder.agent.md](../../.github/agents/coder.agent.md) | Implementation | workable_implementation |
| [.github/agents/verifier.agent.md](../../.github/agents/verifier.agent.md) | Verification | spec_format, testing_strategy |
| [CLAUDE.md](../../CLAUDE.md) | Claude Code entry point (imports `AGENTS.md`) | all |
| [.agents/skills/medora-*/](../../.agents/skills/) | Canonical Agent Skills: on-demand procedures + bundled deterministic scripts (`O16`); mirrored to `.claude/skills/` and `.github/skills/` by `pnpm skills:sync` | spec_format, testing_strategy, story_breakdown, orchestration, retrofit |
| [scripts/check-skills.mjs](../../scripts/check-skills.mjs), [scripts/sync-skills.mjs](../../scripts/sync-skills.mjs) | Skill portability, statute-heading freshness, mirror drift (run by `pnpm test:design`) | orchestration (`O16`) |
## The two loops at a glance

- **Forward** (`workable_implementation`): Architect → Test Author → Coder → Verifier. Tests fail first (red), then implementation. For new/changed behavior.
- **Retrofit** (`retrofit_existing_features`): Architect → Test Author → Verifier (Coder skipped). Characterization tests pass (green) and pin existing behavior. Zero production changes.

Both use the same agents, gates (`send: false` human approval), spec format, and catalog. Within a single phase, agents may parallelize independent subtasks via read-only subagents — see [orchestration.md](./orchestration.md).

Shared rules belong in repository instructions and the statutes. Add a path-scoped `.instructions.md` only when a specific path needs an additional rule or exception; do not create one per feature by default.

## How to navigate

- **To change a rule** → follow [GOVERNANCE.md](./GOVERNANCE.md) §3.
- **To specify a feature** → use [spec_format.md](./spec_format.md); record one spec per story under `docs/specs/{epic_number}_{epic_name}/{feature_number}_{feature_name}/{story_number}_{story_name}.md` and index it in `docs/specs/README.md`.
- **To know what runs where** → see [testing_strategy.md](./testing_strategy.md).
- **To see adoption/gap status** → see the Adoption status table in [workable_implementation.md](./workable_implementation.md).
