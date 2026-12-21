#!/usr/bin/env node
// Validate canonical Agent Skills in .agents/skills (portable format + statute freshness + mirror sync).
// Usage: node scripts/check-skills.mjs [--root <repo>]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CANONICAL, checkMirrors } from "./sync-skills.mjs";

const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ALLOWED_KEYS = new Set(["name", "description"]);
const MAX_LINES = 200;
const WARN_LINES = 150;

const normalize = (s) => s.replace(/\s+/g, " ").trim();

function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return null;
  const fields = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (kv) fields[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return { fields, body: text.slice(m[0].length) };
}

function headingsOf(file) {
  return new Set(
    readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((l) => /^#{1,6}\s+(.*)$/.exec(l))
      .filter(Boolean)
      .map((m) => normalize(m[1])),
  );
}

export function validateSkills(root) {
  const errors = [];
  const warnings = [];
  const dir = path.join(root, CANONICAL);
  if (!existsSync(dir)) return { errors: [`${CANONICAL}: missing`], warnings };
  const headingCache = new Map();

  for (const name of readdirSync(dir).sort()) {
    const skillDir = path.join(dir, name);
    if (!statSync(skillDir).isDirectory()) continue;
    const rel = `${CANONICAL}/${name}/SKILL.md`;
    const file = path.join(skillDir, "SKILL.md");
    if (!existsSync(file)) { errors.push(`${rel}: missing`); continue; }
    const text = readFileSync(file, "utf8");
    const fm = parseFrontmatter(text);
    if (!fm) { errors.push(`${rel}: missing YAML frontmatter`); continue; }

    const { fields, body } = fm;
    for (const key of Object.keys(fields)) {
      if (!ALLOWED_KEYS.has(key)) errors.push(`${rel}: frontmatter key "${key}" not portable (allowed: name, description)`);
    }
    if (!fields.name) errors.push(`${rel}: frontmatter name missing`);
    else {
      if (!NAME_RE.test(fields.name) || fields.name.length > 64) errors.push(`${rel}: name "${fields.name}" must be lowercase-hyphenated, ≤64 chars`);
      if (fields.name !== name) errors.push(`${rel}: name "${fields.name}" must match folder "${name}"`);
    }
    if (!fields.description) errors.push(`${rel}: frontmatter description missing`);
    else if (fields.description.length > 1024) errors.push(`${rel}: description is ${fields.description.length} chars (max 1024)`);

    const lines = body.split(/\r?\n/).length;
    if (lines > MAX_LINES) errors.push(`${rel}: body is ${lines} lines (max ${MAX_LINES}; move detail to references/)`);
    else if (lines > WARN_LINES) warnings.push(`${rel}: body is ${lines} lines (aim ≤${WARN_LINES})`);

    // Statute sources: "- docs/...md#Heading text"
    const sources = /^## Sources\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(body);
    if (!sources) errors.push(`${rel}: missing "## Sources" section`);
    else {
      for (const line of sources[1].split(/\r?\n/)) {
        const m = /^\s*-\s+([^#\s][^#]*?\.md)#(.+)$/.exec(line);
        if (!m) continue;
        const target = path.join(root, m[1]);
        if (!existsSync(target)) { errors.push(`${rel}: source file not found: ${m[1]}`); continue; }
        if (!headingCache.has(target)) headingCache.set(target, headingsOf(target));
        if (!headingCache.get(target).has(normalize(m[2]))) errors.push(`${rel}: missing heading "${m[2].trim()}" in ${m[1]}`);
      }
    }

    // Bundled scripts referenced in the body must exist (path relative to repo root).
    for (const m of body.matchAll(/\.agents\/skills\/([a-z0-9-]+)\/(scripts\/[A-Za-z0-9_.-]+\.m?js)/g)) {
      if (!existsSync(path.join(dir, m[1], m[2]))) errors.push(`${rel}: referenced script not found: .agents/skills/${m[1]}/${m[2]}`);
    }
  }

  for (const d of checkMirrors(root)) errors.push(`${d} — run \`pnpm skills:sync\``);
  return { errors, warnings };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const root = args.includes("--root") ? path.resolve(args[args.indexOf("--root") + 1] ?? ".") : process.cwd();
  const { errors, warnings } = validateSkills(root);
  for (const w of warnings) console.warn(`WARN ${w}`);
  for (const e of errors) console.error(`ERROR ${e}`);
  if (errors.length) {
    console.error(`Skill check failed with ${errors.length} issue(s).`);
    process.exitCode = 1;
  } else console.log("Skills: portable frontmatter, statute sources, scripts, and mirrors are valid.");
}
