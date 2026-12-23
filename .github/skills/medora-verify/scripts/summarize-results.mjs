#!/usr/bin/env node
// Terse summary of Medora test evidence (T10) so agents never load raw reports.
// Usage: node .agents/skills/medora-verify/scripts/summarize-results.mjs [--layer vitest|vitest-integration|playwright|all] [--root <repo>] [--json]
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LAYERS = {
  vitest: "test-evidence-pilot/vitest/results.json",
  "vitest-integration": "test-evidence-pilot/vitest-integration/results.json",
  playwright: "test-evidence-pilot/playwright-results/results.json",
};

const ANSI = /\u001b\[[0-9;]*m/g;
const clip = (msg) => String(msg ?? "").replace(ANSI, "").split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean).slice(0, 3).join(" | ");

function summarizeVitest(json, root) {
  const failures = [];
  for (const file of json.testResults ?? []) {
    for (const t of file.assertionResults ?? []) {
      if (t.status === "failed") {
        failures.push({ file: path.relative(root, file.name ?? "").split(path.sep).join("/"), title: t.fullName ?? t.title, error: clip((t.failureMessages ?? [])[0]) });
      }
    }
    if ((file.assertionResults ?? []).length === 0 && file.status === "failed") {
      failures.push({ file: path.relative(root, file.name ?? "").split(path.sep).join("/"), title: "(suite failed to run)", error: clip(file.message) });
    }
  }
  return {
    passed: json.numPassedTests ?? 0,
    failed: json.numFailedTests ?? failures.length,
    skipped: (json.numPendingTests ?? 0) + (json.numTodoTests ?? 0),
    total: json.numTotalTests ?? 0,
    failures,
  };
}

function summarizePlaywright(json) {
  const failures = [];
  let passed = 0, failed = 0, skipped = 0, flaky = 0;
  const visit = (suite, file) => {
    const f = suite.file ?? file;
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const status = t.status; // expected | unexpected | flaky | skipped
        if (status === "expected") passed++;
        else if (status === "skipped") skipped++;
        else if (status === "flaky") flaky++;
        else {
          failed++;
          const last = (t.results ?? []).at(-1) ?? {};
          failures.push({ file: spec.file ?? f, title: `${spec.title}${t.projectName ? ` [${t.projectName}]` : ""}`, error: clip(last.error?.message ?? (last.errors ?? [])[0]?.message) });
        }
      }
    }
    for (const child of suite.suites ?? []) visit(child, f);
  };
  for (const s of json.suites ?? []) visit(s);
  for (const e of json.errors ?? []) failures.push({ file: "(global)", title: "run error", error: clip(e.message) });
  return { passed, failed, skipped, flaky, total: passed + failed + skipped + flaky, failures };
}

export function summarize(root, layers) {
  const out = [];
  for (const layer of layers) {
    const p = path.join(root, LAYERS[layer]);
    if (!existsSync(p)) { out.push({ layer, status: "not run" }); continue; }
    let json;
    try { json = JSON.parse(readFileSync(p, "utf8")); } catch (e) { out.push({ layer, status: "unreadable", error: clip(e.message) }); continue; }
    const s = layer === "playwright" ? summarizePlaywright(json) : summarizeVitest(json, root);
    out.push({ layer, status: s.failed ? "FAIL" : "PASS", updated: statSync(p).mtime.toISOString(), ...s });
  }
  return out;
}

export function format(results) {
  const lines = [];
  for (const r of results) {
    if (r.status === "not run" || r.status === "unreadable") { lines.push(`${r.layer}: ${r.status}${r.error ? ` (${r.error})` : ""}`); continue; }
    lines.push(`${r.layer}: ${r.status} — ${r.passed} passed, ${r.failed} failed, ${r.skipped} skipped${r.flaky ? `, ${r.flaky} flaky` : ""} (report ${r.updated})`);
    for (const f of r.failures) lines.push(`  FAIL ${f.file} › ${f.title}${f.error ? ` :: ${f.error}` : ""}`);
  }
  return lines.join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const get = (flag, def) => (args.includes(flag) ? args[args.indexOf(flag) + 1] ?? def : def);
  const layer = get("--layer", "all");
  const root = path.resolve(get("--root", process.cwd()));
  if (layer !== "all" && !LAYERS[layer]) {
    console.error(`ERROR unknown --layer ${layer} (use ${Object.keys(LAYERS).join("|")}|all)`);
    process.exit(2);
  }
  const results = summarize(root, layer === "all" ? Object.keys(LAYERS) : [layer]);
  console.log(args.includes("--json") ? JSON.stringify(results, null, 2) : format(results));
  if (results.some((r) => r.status === "FAIL")) process.exitCode = 1;
}
