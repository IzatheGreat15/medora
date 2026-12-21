---
name: medora-retrofit
description: Use when documenting and characterizing an existing, unspecced Medora feature (retrofit loop) — as-is story specs plus green characterization tests with zero production changes.
---

# Medora retrofit loop

Architect → Test Author → Verifier. **Coder is skipped. Zero production diff.**

| Aspect | Forward | Retrofit |
|---|---|---|
| Spec | to-be, before code (`status: forward`) | as-is, reverse-engineered (`status: as-is`) |
| Tests | red first, then implement | characterization tests — expected **green** |
| Success | new behavior works | spec matches code, tests pass, no production change |

A red characterization test = broken harness **or** code differs from the approved as-is spec. Stop for human triage; never fix silently.

## Steps (one feature at a time)
1. **Architect** — one story spec per inventory story (`docs/FEATURE_INVENTORY.md`), `status: as-is`. Scaffold with `medora-spec` (`new-spec.mjs`). Read only the feature's paths; cite the source (`file.ts:fn`) of every behavior claim; record unresolved intent in Open questions.
2. **Gate 1** — O13 review done (see `medora-orchestrate`). For each intent mismatch the human decides: code bug (schedule a forward change — don't fix here) or spec error (back to Architect).
3. **Test Author (design)** — companion maps every `B` to `T` or a human-approved exclusion; O13 Gate 2 review + `pnpm test:design`; leave `review_status: draft`. Load `medora-test-design`.
4. **Gate 2** — human sets `review_status: approved`.
5. **Test Author (implement)** — tests pass; titles carry `S#:T#` + polarity; mark cases `implemented`. Run `check-test-files.mjs` on new files.
6. **Gate 3** — green, assertions pin outputs/UI/state/side effects (not just "renders"); `pnpm test:design` passes.
7. **Verifier** — focused + regression tests, `pnpm test:design`, lint/build; confirm `git diff --stat -- app lib components supabase` is empty. Load `medora-verify`.
8. **Gate 4** — approve report; mark feature verified in `docs/specs/README.md`.

Statute wins on conflict; read only the linked heading.

## Sources
- docs/agentic_workflows/retrofit_existing_features.md#How the retrofit loop differs
- docs/agentic_workflows/retrofit_existing_features.md#The retrofit loop, per feature
- docs/agentic_workflows/retrofit_existing_features.md#Keeping the two loops seamless
- docs/agentic_workflows/spec_format.md#How each loop uses the artifacts
