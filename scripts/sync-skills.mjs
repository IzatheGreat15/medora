#!/usr/bin/env node
// Mirror canonical skills (.agents/skills) into agent-specific discovery folders.
//   .agents/skills  → Antigravity, Codex (canonical, edit here)
//   .claude/skills  → Claude Code (also read by GitHub Copilot)
//   .github/skills  → GitHub Copilot
// Usage: node scripts/sync-skills.mjs [--check] [--root <repo>]
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CANONICAL = ".agents/skills";
export const MIRRORS = [".claude/skills", ".github/skills"];
const README_NAME = "README.md";
export const MIRROR_README =
  "# Generated skills mirror\n\nGenerated from `.agents/skills/` by `pnpm skills:sync`. Do not edit files here — edit `.agents/skills/` and re-run the sync. `pnpm test:design` fails if this mirror drifts.\n";

function listFiles(dir, base = dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) listFiles(full, base, out);
    else out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out.sort();
}

const norm = (buf) => buf.toString("utf8").replace(/\r\n/g, "\n");

export function expectedMirror(root) {
  const src = path.join(root, CANONICAL);
  const files = new Map();
  for (const rel of listFiles(src)) files.set(rel, norm(readFileSync(path.join(src, rel))));
  files.set(README_NAME, MIRROR_README);
  return files;
}

export function checkMirrors(root) {
  const drift = [];
  const expected = expectedMirror(root);
  for (const mirror of MIRRORS) {
    const dir = path.join(root, mirror);
    const actual = new Set(listFiles(dir));
    for (const [rel, content] of expected) {
      if (!actual.has(rel)) drift.push(`${mirror}/${rel}: missing`);
      else if (norm(readFileSync(path.join(dir, rel))) !== content) drift.push(`${mirror}/${rel}: differs from ${CANONICAL}`);
      actual.delete(rel);
    }
    for (const rel of actual) drift.push(`${mirror}/${rel}: stale (not in ${CANONICAL})`);
  }
  return drift;
}

export function syncMirrors(root) {
  const expected = expectedMirror(root);
  let written = 0;
  for (const mirror of MIRRORS) {
    const dir = path.join(root, mirror);
    for (const rel of listFiles(dir)) {
      if (!expected.has(rel)) rmSync(path.join(dir, rel));
    }
    for (const [rel, content] of expected) {
      const out = path.join(dir, rel);
      if (existsSync(out) && norm(readFileSync(out)) === content) continue;
      mkdirSync(path.dirname(out), { recursive: true });
      writeFileSync(out, content, "utf8");
      written++;
    }
  }
  return written;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const root = args.includes("--root") ? path.resolve(args[args.indexOf("--root") + 1] ?? ".") : process.cwd();
  if (args.includes("--check")) {
    const drift = checkMirrors(root);
    for (const d of drift) console.error(`ERROR ${d}`);
    if (drift.length) {
      console.error("Skill mirrors drifted — run `pnpm skills:sync`.");
      process.exitCode = 1;
    } else console.log("Skill mirrors are in sync.");
  } else {
    console.log(`Synced skills to ${MIRRORS.join(", ")} (${syncMirrors(root)} file(s) written).`);
  }
}
