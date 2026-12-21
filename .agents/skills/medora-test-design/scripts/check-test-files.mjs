#!/usr/bin/env node
// Fast, scoped static check of Medora test files (T5 polarity, T10 fixture import, no `as never`).
// Usage: node .agents/skills/medora-test-design/scripts/check-test-files.mjs <file|dir>... [--json]
// Exit 1 on errors; warnings never fail. Full gate remains `pnpm test:design`.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Reuse the canonical AST helpers from scripts/check-test-designs.mjs (same depth from every mirror).
let astHelpers = null;
try {
  astHelpers = await import(new URL("../../../../scripts/check-test-designs.mjs", import.meta.url).href);
} catch {
  astHelpers = null; // fall back to regex when run outside the Medora repo
}

const TEST_FILE = /\.(test|spec)\.(t|j)sx?$/;
const TITLE_CALL = /\b(?:it|test)(?:\.(?:only|skip|fixme|fail|concurrent))?\s*\(\s*(["'`])((?:\\.|(?!\1).)*)\1/g;
const EACH_CALL = /\b(?:it|test)\.each\b/;
const TAG = /\[(OK-RECOVERY|OK|NG)\]/g;
const MARKER = /\bS\d+\.\d+\.\d+:T\d+\b/;

function walk(target, out) {
  if (!existsSync(target)) return;
  const st = statSync(target);
  if (st.isDirectory()) {
    for (const name of readdirSync(target)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      walk(path.join(target, name), out);
    }
  } else if (TEST_FILE.test(target)) out.push(target);
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

export function checkFile(file, root = process.cwd()) {
  const issues = [];
  const rel = path.relative(root, file).split(path.sep).join("/");
  const text = readFileSync(file, "utf8");
  const add = (level, index, msg) => issues.push({ level, file: rel, line: index == null ? 1 : lineOf(text, index), msg });

  for (const m of text.matchAll(TITLE_CALL)) {
    const title = m[2];
    const tags = [...title.matchAll(TAG)].map((t) => t[1]);
    if (tags.length === 0) add("error", m.index, `test title has no [OK]/[NG]/[OK-RECOVERY] tag: "${title.slice(0, 80)}"`);
    else if (tags.length > 1) add("error", m.index, `test title has ${tags.length} polarity tags (T5 requires exactly one): "${title.slice(0, 80)}"`);
    if (!MARKER.test(title)) add("warn", m.index, `test title has no S#.#.#:T# marker: "${title.slice(0, 80)}"`);
  }
  if (EACH_CALL.test(text)) {
    // Uniform polarity check is semantic; flag files mixing OK and NG rows in .each literal titles.
    const eachTitles = [...text.matchAll(/\.each\([\s\S]*?\)\s*\(\s*(["'`])((?:\\.|(?!\1).)*)\1/g)];
    for (const m of eachTitles) {
      const tags = new Set([...m[2].matchAll(TAG)].map((t) => t[1]));
      if (tags.has("OK") && tags.has("NG")) add("error", m.index, "it.each title mixes OK and NG (T5)");
    }
  }
  for (const m of text.matchAll(/\bas\s+never\b/g)) add("error", m.index, "`as never` cast (forbidden on action inputs)");

  const isE2E = /(^|\/)tests\/e2e\//.test(rel) && /\.spec\.(t|j)sx?$/.test(rel) && !/\/fixtures\//.test(rel);
  if (isE2E) {
    const rawImport = astHelpers ? astHelpers.hasRawPlaywrightTestImport(file) : /import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*["']@playwright\/test["']/.test(text);
    const medoraImport = astHelpers ? astHelpers.hasMedoraFixtureTestImport(file) : /import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*["'][^"']*fixtures\/medora\.fixture(?:\.ts)?["']/.test(text);
    if (rawImport) add("error", text.indexOf("@playwright/test"), "E2E spec imports `test` from @playwright/test (T10: use tests/e2e/fixtures/medora.fixture.ts)");
    else if (!medoraImport) add("error", null, "E2E spec does not import `test` from tests/e2e/fixtures/medora.fixture.ts (T10)");
    const titles = [...text.matchAll(TITLE_CALL)].length;
    const gotos = [...text.matchAll(/\bpage\.goto\s*\(/g)].length;
    if (titles > 0 && gotos > titles) add("warn", null, `${gotos} page.goto calls for ${titles} tests — check T5 (≤1 goto per test)`);
  }
  return issues;
}

export function checkPaths(targets, root = process.cwd()) {
  const files = [];
  for (const t of targets) walk(path.resolve(root, t), files);
  return { files: files.length, issues: files.flatMap((f) => checkFile(f, root)) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const targets = args.filter((a) => a !== "--json");
  const { files, issues } = checkPaths(targets.length ? targets : ["tests"]);
  const errors = issues.filter((i) => i.level === "error");
  if (json) console.log(JSON.stringify({ files, issues }, null, 2));
  else {
    for (const i of issues) console.log(`${i.level.toUpperCase()} ${i.file}:${i.line} ${i.msg}`);
    console.log(`checked ${files} file(s): ${errors.length} error(s), ${issues.length - errors.length} warning(s)`);
  }
  if (errors.length) process.exitCode = 1;
}
