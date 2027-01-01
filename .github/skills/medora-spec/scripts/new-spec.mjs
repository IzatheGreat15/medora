#!/usr/bin/env node
// Scaffold a Medora story spec + mirrored Test Design companion.
// Usage: node .agents/skills/medora-spec/scripts/new-spec.mjs <epic_dir> <feature_dir> <story_slug> <S#.#.#> "<Title>" [--root <repo>]
// e.g.   node .agents/skills/medora-spec/scripts/new-spec.mjs 1_bookings_appointments 1.2_public_booking 1.2.3_pick_slot S1.2.3 "Patient picks a slot"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function scaffold({ root, epic, feature, story, storyId, title, date }) {
  const errors = [];
  if (!/^\d+_[a-z0-9_]+$/.test(epic)) errors.push(`epic_dir "${epic}" must look like 1_bookings_appointments`);
  if (!/^\d+(\.\d+)?_[a-z0-9_]+$/.test(feature)) errors.push(`feature_dir "${feature}" must look like 1.2_public_booking`);
  if (!/^\d+(\.\d+){0,2}_[a-z0-9_]+$/.test(story)) errors.push(`story_slug "${story}" must look like 1.2.3_pick_slot`);
  if (!/^S\d+\.\d+\.\d+$/.test(storyId)) errors.push(`story id "${storyId}" must look like S1.2.3`);
  if (!title) errors.push("title is required");
  if (errors.length) return { errors, created: [] };

  const rel = path.join(epic, feature, `${story}.md`);
  const specPath = path.join(root, "docs", "specs", rel);
  const designPath = path.join(root, "docs", "test_designs", rel);
  for (const p of [specPath, designPath]) {
    if (existsSync(p)) errors.push(`exists, refusing to overwrite: ${path.relative(root, p)}`);
  }
  if (errors.length) return { errors, created: [] };

  const toPosix = (p) => p.split(path.sep).join("/");
  const vars = {
    TITLE: title,
    FEATURE_SLUG: feature.replace(/^[\d.]+_/, "").replace(/_/g, "-"),
    STORY_ID: storyId,
    DATE: date,
    TEST_DESIGN_LINK: toPosix(path.relative(path.dirname(specPath), designPath)),
    SOURCE_SPEC_LINK: toPosix(path.relative(path.dirname(designPath), specPath)),
  };
  const fill = (tpl) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
  const created = [];
  for (const [tpl, out] of [["spec.md", specPath], ["test-design.md", designPath]]) {
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, fill(readFileSync(path.join(SKILL_DIR, "templates", tpl), "utf8")), "utf8");
    created.push(toPosix(path.relative(root, out)));
  }
  return { errors, created };
}

function manilaDate() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let root = process.cwd();
  const ri = args.indexOf("--root");
  if (ri !== -1) { root = path.resolve(args[ri + 1] ?? "."); args.splice(ri, 2); }
  const [epic, feature, story, storyId, title] = args;
  const { errors, created } = scaffold({ root, epic, feature, story, storyId, title, date: manilaDate() });
  for (const e of errors) console.error(`ERROR ${e}`);
  for (const c of created) console.log(`created ${c}`);
  if (errors.length) process.exitCode = 1;
  else console.log("Next: fill sections, add row to docs/specs/README.md, run pnpm test:design.");
}
