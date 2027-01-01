---
name: medora-spec
description: Use when writing, updating, or reviewing a Medora story spec (Architect role, Gate 1), breaking a feature into stories, or scaffolding a new spec + Test Design companion pair under docs/specs and docs/test_designs.
---

# Medora story spec (Gate 1)

Condensed procedure. The statutes listed under Sources are authoritative.

## 1. Size the story first (SB rules)
- Classify the feature archetype (SB2): **EM** Entity-management (CRUD + guarded transitions) · **TF** Transactional flow (steps + side effects) · **RA** Read/analytics/content · **AC** Access control.
- Spine: EM → Create / Search-Filter-Read / Update / Delete / each guarded state transition (SB3). TF → one story per meaningful step, the commit, each side effect, each standalone guard (SB4). RA → one per metric/chart, search/filter, single view + not-found (SB5). AC → one per actor/resource boundary (SB12).
- One story ≈ 3–10 `B#` rows (SB6); independently testable (SB7); side effects get their own story or explicit behavior (SB8).
- Story statement: "As a `<persona>`, I can `<capability>`, so that `<outcome>`." (SB11).
- Never: force CRUD onto flow/analytics, create placeholder stories, collapse a transition into "Update", or leave a story too big to review in one reading (SB10).

## 2. Scaffold (deterministic — do not hand-create paths)
```
node .agents/skills/medora-spec/scripts/new-spec.mjs <epic_dir> <feature_dir> <story_file_slug> <S#.#.#> "<Story title>"
# e.g. node .agents/skills/medora-spec/scripts/new-spec.mjs 1_bookings_appointments 1.2_public_booking 1.2.3_pick_slot S1.2.3 "Patient picks a slot"
```
Creates `docs/specs/<epic>/<feature>/<story>.md` and the mirrored `docs/test_designs/...` companion from `templates/`, with IDs, dates and relative links filled in. Refuses to overwrite (exit 1). Then add the story row to `docs/specs/README.md`.

## 3. Fill the spec (template sections)
Frontmatter: `title, feature, story, status (as-is | forward | draft), created, updated, paths`.
1. **Overview** — one paragraph: capability + who uses it.
2. **Requirements** — `| ID | Requirement | Source |` (`R#`; forward: stakeholder, retrofit: file path).
3. **Behavior** — `| ID | Behavior statement | Maps to | Source / notes |` (`B#`, "When X, the system does Y").
4. **Test plan** — layers that apply and why + link to companion. **No `T` cases here.**
5. Risks & edge cases · 6. Open questions · 7. Verification (`V#` table, Verifier-owned)
8. **Story flow diagrams** (S1): Screen Transition Diagram (start at Guest Landing if a real button path exists; never invent a path) + Mermaid `sequenceDiagram`. Outside the fingerprinted sections.

Ownership: Architect owns `R`/`B` + test approach; Test Author owns `T`; Verifier owns `V`. IDs are never reused; removed behaviors stay as tombstones.

## 4. Traceability & freshness
- Test titles: `S1.2.2:T1 [NG] — malformed booking ID is rejected`. Each `T` maps to `B` IDs of the **same polarity**; every `B` needs a `T` or a human-approved exclusion.
- `contract_hash` covers Requirements + Behavior + Test plan. Editing them makes the companion stale → Test Author re-stamps (`pnpm test:design:stamp`) and humans re-approve.
- Multi-story change → one spec + companion per affected story; never merge.

## 5. Gate 1 review (O13)
- Substantive (new story, contract/security/state edits) → one read-only reviewer, sequential passes with a verdict each: **Security & Tenancy → Domain & Architecture → UX & States**. Reads only the target spec + relevant source. Load `medora-orchestrate` for tiering.
- Minor/typo → inline self-check, 0 subagents.
- Gate 1 approves Sections 1–3, 5–6, 8: behaviors accurate (retrofit) or desired (forward), claims sourced.

## 6. Check
Run `pnpm test:design` (links, IDs, paths, freshness). Do not re-read statutes unless it reports a failure you cannot explain.

Statute wins on conflict; read only the linked heading.

## Sources
- docs/agentic_workflows/spec_format.md#Story spec template
- docs/agentic_workflows/spec_format.md#Traceability model
- docs/agentic_workflows/spec_format.md#Coverage and freshness rules
- docs/agentic_workflows/spec_format.md#Naming and conventions
- docs/agentic_workflows/spec_format.md#Gate mapping
- docs/agentic_workflows/spec_format.md#Mermaid diagram pilot
- docs/agentic_workflows/story_breakdown.md#Feature archetypes (SB2)
- docs/agentic_workflows/story_breakdown.md#Story-spine per archetype (SB3–SB5, SB12)
- docs/agentic_workflows/story_breakdown.md#Sizing rules (SB6–SB8)
- docs/agentic_workflows/story_breakdown.md#Anti-patterns (SB10)
- docs/agentic_workflows/orchestration.md#Upstream vs. downstream review tiering (O13)
