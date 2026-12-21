import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import { validateSkills } from "./check-skills.mjs";
import { syncMirrors } from "./sync-skills.mjs";
import { format, summarize } from "../.agents/skills/medora-verify/scripts/summarize-results.mjs";
import { checkFile as checkTestFile } from "../.agents/skills/medora-test-design/scripts/check-test-files.mjs";
import { checkFile as checkTenancyFile } from "../.agents/skills/medora-implement/scripts/check-tenancy.mjs";
import { scaffold } from "../.agents/skills/medora-spec/scripts/new-spec.mjs";

const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

function tempRoot() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "medora-skills-"));
  temps.push(dir);
  return dir;
}

function write(root, rel, content) {
  const full = path.join(root, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content, "utf8");
  return full;
}

function skillRepo({ name = "demo-skill", folder = "demo-skill", heading = "Real heading" } = {}) {
  const root = tempRoot();
  write(root, "docs/statute.md", "# Statute\n\n## Real heading\n\ntext\n");
  write(
    root,
    `.agents/skills/${folder}/SKILL.md`,
    `---\nname: ${name}\ndescription: Use when testing.\n---\n\n# Demo\n\n## Sources\n- docs/statute.md#${heading}\n`,
  );
  syncMirrors(root);
  return root;
}

test("SK1 [OK] — valid portable skill with existing statute heading and synced mirrors passes", () => {
  assert.deepEqual(validateSkills(skillRepo()).errors, []);
});

test("SK2 [NG] — source heading missing from statute is reported", () => {
  const { errors } = validateSkills(skillRepo({ heading: "Renamed heading" }));
  assert.ok(errors.some((e) => e.includes('missing heading "Renamed heading"')), errors.join("\n"));
});

test("SK3 [NG] — frontmatter name not matching folder is reported", () => {
  const { errors } = validateSkills(skillRepo({ name: "other-name" }));
  assert.ok(errors.some((e) => e.includes('must match folder "demo-skill"')), errors.join("\n"));
});

test("SK4 [NG] — mirror drift after canonical edit is reported", () => {
  const root = skillRepo();
  write(root, ".agents/skills/demo-skill/extra.md", "new\n");
  const { errors } = validateSkills(root);
  assert.ok(errors.some((e) => e.includes(".claude/skills/demo-skill/extra.md: missing")), errors.join("\n"));
});

test("SK5 [NG] — non-portable frontmatter key is reported", () => {
  const root = skillRepo();
  write(root, ".agents/skills/demo-skill/SKILL.md", "---\nname: demo-skill\ndescription: x\nsources: a\n---\n\n## Sources\n");
  syncMirrors(root);
  const { errors } = validateSkills(root);
  assert.ok(errors.some((e) => e.includes('key "sources" not portable')), errors.join("\n"));
});

test("SR1 [OK] — summarize-results reports missing evidence as not run", () => {
  const out = format(summarize(tempRoot(), ["vitest", "playwright"]));
  assert.match(out, /vitest: not run/);
  assert.match(out, /playwright: not run/);
});

test("SR2 [NG] — summarize-results prints vitest failure with clipped, ANSI-free error", () => {
  const root = tempRoot();
  write(
    root,
    "test-evidence-pilot/vitest/results.json",
    JSON.stringify({
      numPassedTests: 1, numFailedTests: 1, numPendingTests: 0, numTodoTests: 0, numTotalTests: 2,
      testResults: [{ name: path.join(root, "tests/unit/a.test.ts"), assertionResults: [
        { status: "passed", fullName: "S1.1.1:T1 [OK] — ok" },
        { status: "failed", fullName: "S1.1.1:T2 [NG] — bad", failureMessages: ["\u001b[31mAssertionError: expected 403\u001b[39m\nline2\nline3\nline4"] },
      ] }],
    }),
  );
  const [r] = summarize(root, ["vitest"]);
  assert.equal(r.status, "FAIL");
  assert.equal(r.failures[0].error, "AssertionError: expected 403 | line2 | line3");
  assert.equal(r.failures[0].file, "tests/unit/a.test.ts");
});

test("SR3 [NG] — summarize-results prints playwright unexpected result", () => {
  const root = tempRoot();
  write(
    root,
    "test-evidence-pilot/playwright-results/results.json",
    JSON.stringify({ suites: [{ file: "bookings/x.spec.ts", specs: [{ title: "S1.1.1:T9 [OK] — book", file: "bookings/x.spec.ts", tests: [
      { status: "unexpected", projectName: "e2e", results: [{ error: { message: "Timeout 5000ms" } }] },
    ] }] }] }),
  );
  const [r] = summarize(root, ["playwright"]);
  assert.equal(r.failed, 1);
  assert.match(format([r]), /FAIL bookings\/x\.spec\.ts › S1\.1\.1:T9 \[OK\] — book \[e2e\] :: Timeout 5000ms/);
});

test("TF1 [OK] — test file with one polarity tag and marker has no errors", () => {
  const root = tempRoot();
  const f = write(root, "tests/unit/x/a.test.ts", 'it("S1.1.1:T1 [OK] — works", () => {});\n');
  assert.deepEqual(checkTestFile(f, root).filter((i) => i.level === "error"), []);
});

test("TF2 [NG] — test title mixing OK and NG is an error", () => {
  const root = tempRoot();
  const f = write(root, "tests/unit/x/a.test.ts", 'it("S1.1.1:T1 [OK] [NG] — bundled", () => {});\n');
  assert.ok(checkTestFile(f, root).some((i) => i.level === "error" && /polarity tags/.test(i.msg)));
});

test("TF3 [NG] — `as never` cast is an error", () => {
  const root = tempRoot();
  const f = write(root, "tests/functions/x/a.test.ts", 'it("S1.1.1:T1 [OK] — x", () => { run({} as never); });\n');
  assert.ok(checkTestFile(f, root).some((i) => /as never/.test(i.msg)));
});

test("TN1 [NG] — admin client query without clinic_id is flagged", () => {
  const root = tempRoot();
  const f = write(root, "lib/x/q.ts", 'const s = createSupabaseAdmin();\nawait s.from("bookings").select("*");\n');
  assert.ok(checkTenancyFile(f, root).some((i) => i.level === "error"));
});

test("TN2 [OK] — admin client query scoped by clinic_id passes", () => {
  const root = tempRoot();
  const f = write(root, "lib/x/q.ts", 'const s = createSupabaseAdmin();\nawait s.from("bookings").select("*").eq("clinic_id", id);\n');
  assert.deepEqual(checkTenancyFile(f, root).filter((i) => i.level === "error"), []);
});

test("NS1 [OK] — new-spec scaffolds spec and companion with relative links", () => {
  const root = tempRoot();
  const { errors, created } = scaffold({ root, epic: "1_bookings", feature: "2_public", story: "3_pick_slot", storyId: "S1.2.3", title: "Pick slot", date: "2026-12-21" });
  assert.deepEqual(errors, []);
  assert.deepEqual(created, ["docs/specs/1_bookings/2_public/3_pick_slot.md", "docs/test_designs/1_bookings/2_public/3_pick_slot.md"]);
});

test("NS2 [NG] — new-spec refuses to overwrite an existing spec", () => {
  const root = tempRoot();
  write(root, "docs/specs/1_bookings/2_public/3_pick_slot.md", "x");
  const { errors } = scaffold({ root, epic: "1_bookings", feature: "2_public", story: "3_pick_slot", storyId: "S1.2.3", title: "Pick slot", date: "2026-12-21" });
  assert.ok(errors.some((e) => e.includes("refusing to overwrite")));
});
