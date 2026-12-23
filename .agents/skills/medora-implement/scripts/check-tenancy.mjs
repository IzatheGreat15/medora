#!/usr/bin/env node
// Heuristic tenancy / timezone check for Medora app code.
// Usage: node .agents/skills/medora-implement/scripts/check-tenancy.mjs [paths...] [--json]
// No paths → git-changed + untracked files under app/ lib/ components/.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CODE = /\.(ts|tsx|js|jsx|mjs)$/;
const SCOPES = ["app/", "lib/", "components/"];
const ADMIN_CALL = /\b(createSupabaseAdmin|createRecord|updateRecord)\s*\(/;
const TABLE_TOUCH = /\.from\s*\(|\btable\s*:/;
const DATE_FORMAT = /\b(toLocaleDateString|toLocaleTimeString|toLocaleString|Intl\.DateTimeFormat|getHours|getDate|setHours)\b/;
// The helpers themselves are the RLS-bypass primitives, not callers.
const EXEMPT = new Set(["lib/supabase/admin.ts", "lib/db/audited-mutations.ts"]);
// Reviewed files that are intentionally global/cross-tenant.
const CROSS_TENANT_ALLOWLIST = new Map([
  ["lib/email/process-email-queue.ts", "global cron worker claiming queued emails by id + status"],
  ["lib/email/resolvers/staff.ts", "internal email resolver looking up a single staffId + auth user"],
  ["app/api/subscription-plans/route.ts", "public read of global subscription_plans catalog"],
  ["app/api/admin/subscription-plans/route.ts", "requirePlatformAdmin() CRUD on global subscription_plans catalog"],
]);

function walk(target, out) {
  if (!existsSync(target)) return;
  const st = statSync(target);
  if (st.isDirectory()) {
    for (const name of readdirSync(target)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      walk(path.join(target, name), out);
    }
  } else if (CODE.test(target)) out.push(target);
}

function changedFiles(root) {
  const run = (args) => {
    try {
      return execFileSync("git", args, { cwd: root, encoding: "utf8" }).split(/\r?\n/).filter(Boolean);
    } catch {
      return [];
    }
  };
  const files = new Set([...run(["diff", "--name-only", "HEAD"]), ...run(["ls-files", "--others", "--exclude-standard"])]);
  return [...files].filter((f) => CODE.test(f) && SCOPES.some((s) => f.startsWith(s))).map((f) => path.join(root, f));
}

export function checkFile(file, root = process.cwd()) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  if (EXEMPT.has(rel) || /\.(test|spec)\./.test(rel)) return [];
  const text = readFileSync(file, "utf8");
  const issues = [];
  const firstLine = (re) => {
    const m = re.exec(text);
    return m ? text.slice(0, m.index).split("\n").length : 1;
  };
  if (ADMIN_CALL.test(text) && TABLE_TOUCH.test(text) && !/clinic_id/.test(text) && !CROSS_TENANT_ALLOWLIST.has(rel)) {
    issues.push({ level: "error", file: rel, line: firstLine(ADMIN_CALL), msg: "RLS-bypass client/mutation used but no clinic_id scoping in file (T8) — verify tenant filter or justify cross-tenant access" });
  }
  if (DATE_FORMAT.test(text) && !/Asia\/Manila/.test(text)) {
    issues.push({ level: "warn", file: rel, line: firstLine(DATE_FORMAT), msg: "date/time formatting without Asia/Manila in file — verify clinic timezone" });
  }
  return issues;
}

export function checkPaths(targets, root = process.cwd()) {
  const files = [];
  if (targets.length) for (const t of targets) walk(path.resolve(root, t), files);
  else files.push(...changedFiles(root).filter((f) => existsSync(f)));
  return { files: files.length, issues: files.flatMap((f) => checkFile(f, root)) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const { files, issues } = checkPaths(args.filter((a) => a !== "--json"));
  const errors = issues.filter((i) => i.level === "error");
  if (json) console.log(JSON.stringify({ files, issues }, null, 2));
  else {
    for (const i of issues) console.log(`${i.level.toUpperCase()} ${i.file}:${i.line} ${i.msg}`);
    console.log(`checked ${files} file(s): ${errors.length} error(s), ${issues.length - errors.length} warning(s)`);
  }
  if (errors.length) process.exitCode = 1;
}
