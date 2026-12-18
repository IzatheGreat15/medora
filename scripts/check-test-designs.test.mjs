import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  computeContractHash,
  stampTestDesigns,
  validateTestDesigns,
} from "./check-test-designs.mjs";

function createFixture(options = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), "medora-test-design-"));
  const relativeStoryPath = path.join(
    "1_demo",
    "1.1_feature",
    "1.1.1_story.md",
  );
  const storyPath = path.join(root, "docs", "specs", relativeStoryPath);
  const designPath = path.join(root, "docs", "test_designs", relativeStoryPath);
  const storyDirectory = path.dirname(storyPath);
  const designDirectory = path.dirname(designPath);
  mkdirSync(storyDirectory, { recursive: true });
  mkdirSync(designDirectory, { recursive: true });

  const linkPath = path
    .relative(storyDirectory, designPath)
    .replace(/\\/g, "/");
  const sourceSpecPath = path
    .relative(designDirectory, storyPath)
    .replace(/\\/g, "/");
  const behaviorRows = options.behaviors ?? ["B1"];
  const coveredBehaviors = options.coveredBehaviors ?? ["B1"];
  const pathsLine = options.paths
    ? `\npaths: [${options.paths.map((p) => `"${p}"`).join(", ")}]`
    : "";
  const story = `---
title: Demo story
feature: demo
story: S1.1.1
status: as-is${pathsLine}
---

## 2. Requirements
| ID | Requirement | Source |
|----|-------------|--------|
| R1 | Do the demo | source |

## 3. Behavior
| ID | Behavior | Maps to | Source |
|----|----------|---------|--------|
${behaviorRows.map((id) => `| ${id} | Demo behavior | R1 | source |`).join("\n")}

## 4. Test plan
Function tests cover the behavior.
Detailed cases: [Test Design](${linkPath})
`;
  writeFileSync(storyPath, story);

  const hash = options.staleHash
    ? "0".repeat(64)
    : computeContractHash(story);
  const reviewStatus =
    options.reviewStatus ?? (options.implemented ? "approved" : "draft");
  const defaultCases = [
    {
      id: "T1",
      layer: options.layer ?? "function",
      polarity: options.polarity ?? "OK",
      covers: coveredBehaviors.join(", "),
      scenario: "Valid fixture invokes the behavior",
      oracle: "Expected result is returned",
      status: options.implemented ? "implemented" : "planned",
    },
  ];
  const caseList = options.testCases ?? defaultCases;
  const cases = caseList
    .map(
      (item) =>
        `| ${item.id} | ${item.layer ?? "function"} | ${item.polarity ?? "OK"} | ${item.covers ?? "B1"} | ${item.scenario ?? "Valid fixture"} | ${item.oracle ?? "Expected outcome"} | ${item.status ?? "planned"} |`,
    )
    .join("\n");
  const activeE2eWalkthroughs = caseList
    .filter(
      (item) =>
        (item.layer ?? "function") === "e2e" &&
        (item.status ?? "planned") !== "retired",
    )
    .map(
      (item) =>
        `### ${item.id} — Demo E2E walkthrough\n\n\`\`\`mermaid\nflowchart LR\n  A[Start] --> B[Assert]\n\`\`\``,
    )
    .join("\n\n");
  const walkthroughContent =
    options.walkthroughs !== undefined
      ? options.walkthroughs
      : activeE2eWalkthroughs;
  const walkthroughSection = walkthroughContent
    ? `\n## Detailed case walkthroughs (E2E)\n${walkthroughContent}\n`
    : "";
  const testDesign = `---
title: Demo story — Test Design
feature: demo
story: S1.1.1
source_spec: ${sourceSpecPath}
contract_hash: ${hash}
review_status: ${reviewStatus}
---

## Scope and isolation
Use an isolated fixture.

## Test cases
| T ID | Layer | Polarity | Covers | Scenario / Input | Expected Oracle | Status |
|------|-------|----------|--------|------------------|-----------------|--------|
${cases}
${walkthroughSection}
## Explicitly untested behaviors
| Behavior | Reason | Human approver |
|----------|--------|----------------|
${(options.justified ?? []).map((item) => `| ${item.behavior} | ${item.reason} | ${item.approver} |`).join("\n") || "| None | — | — |"}
`;
  writeFileSync(designPath, testDesign);

  if (options.testFiles) {
    for (const file of options.testFiles) {
      const fullPath = path.join(root, file.path);
      mkdirSync(path.dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, file.content);
    }
  } else if (options.implemented) {
    const dirMap = {
      unit: "unit",
      function: "functions",
      frontend: "frontend",
      integration: "integration",
      api: "api",
      e2e: "e2e",
    };
    const layer = options.layer ?? "function";
    const ext = layer === "e2e" || layer === "api" ? "spec.ts" : "test.ts";
    const testPath = path.join(
      root,
      "tests",
      dirMap[layer],
      "demo",
      `demo.${ext}`,
    );
    mkdirSync(path.dirname(testPath), { recursive: true });
    const defaultContent =
      layer === "e2e"
        ? `import { expect, test } from "../fixtures/medora.fixture";\ntest("S1.1.1:T1 [${options.polarity ?? "OK"}] demo test case", async ({ page }) => { await page.goto("/demo"); await expect(page).toHaveURL(/demo/); });`
        : `it("S1.1.1:T1 [${options.polarity ?? "OK"}] demo test case", () => { expect(1).toBe(1); });`;
    const content = options.testContent ?? defaultContent;
    writeFileSync(testPath, content);
  }

  return { root, storyPath, designPath };
}

function withFixture(options, callback) {
  const fixture = createFixture(options);
  try {
    callback(fixture);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
}

test("accepts a current linked design with complete behavior coverage", () => {
  withFixture({}, ({ root }) => {
    assert.deepEqual(validateTestDesigns(root), []);
  });
});

test("reports a behavior without a test or explicit exclusion", () => {
  withFixture({ behaviors: ["B1", "B2"] }, ({ root }) => {
    const errors = validateTestDesigns(root);
    assert.ok(errors.some((error) => error.includes("B2 has no test case")));
  });
});

test("accepts a justified behavior exclusion", () => {
  withFixture(
    {
      behaviors: ["B1", "B2"],
      reviewStatus: "approved",
      justified: [
        { behavior: "B2", reason: "Manual-only audit", approver: "Human" },
      ],
    },
    ({ root }) => {
      assert.deepEqual(validateTestDesigns(root), []);
    },
  );
});

test("requires human approval for behavior exclusions", () => {
  withFixture(
    {
      behaviors: ["B1", "B2"],
      justified: [
        { behavior: "B2", reason: "Manual-only audit", approver: "Human" },
      ],
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) =>
          error.includes("behavior exclusions require an approved Test Design"),
        ),
      );
    },
  );
});

test("reports stale contract fingerprints", () => {
  withFixture({ staleHash: true }, ({ root }) => {
    const errors = validateTestDesigns(root);
    assert.ok(
      errors.some((error) => error.includes("contract hash is stale")),
    );
  });
});

test("requires implementation markers for cases marked implemented", () => {
  withFixture({ implemented: true }, ({ root }) => {
    assert.deepEqual(validateTestDesigns(root), []);
  });
});

test("stamping a changed approved contract resets review to draft", () => {
  withFixture(
    { reviewStatus: "approved" },
    ({ root, storyPath, designPath }) => {
      const story = readFileSync(storyPath, "utf8").replace(
        "Function tests cover the behavior.",
        "Function and frontend tests cover the behavior.",
      );
      writeFileSync(storyPath, story);

      const result = stampTestDesigns(root);
      assert.deepEqual(result, { errors: [], updated: 1 });
      assert.match(readFileSync(designPath, "utf8"), /review_status: draft/);
      assert.deepEqual(validateTestDesigns(root), []);
    },
  );
});

test("rejects comment-only marker masquerading as implemented", () => {
  withFixture(
    {
      implemented: true,
      testContent: `// S1.1.1:T1 [OK] only in a comment\nit("unrelated", () => { expect(true).toBe(true); });`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) =>
          error.includes("no active test block claiming S1.1.1:T1"),
        ),
      );
    },
  );
});

test("rejects empty test callback body", () => {
  withFixture(
    {
      implemented: true,
      testContent: `it("S1.1.1:T1 [OK] empty body", () => {});`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(errors.some((error) => error.includes("empty body")));
    },
  );
});

test("rejects it.skip for an implemented case while allowing runtime test.skip guard", () => {
  withFixture(
    {
      implemented: true,
      testContent: `it.skip("S1.1.1:T1 [OK] skipped registration", () => { expect(1).toBe(1); });`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) =>
          error.includes("no active test block claiming S1.1.1:T1"),
        ),
      );
    },
  );

  withFixture(
    {
      implemented: true,
      layer: "e2e",
      testContent: `import { expect, test } from "../fixtures/medora.fixture";
      test("S1.1.1:T1 [OK] runtime skip guard", async ({ page }) => {
        test.skip(!process.env.E2E_TEST_DATABASE, "needs DB");
        await page.goto("/demo");
        await expect(page).toHaveURL(/demo/);
      });`,
    },
    ({ root }) => {
      assert.deepEqual(validateTestDesigns(root), []);
    },
  );
});

test("rejects implemented case on a draft Test Design", () => {
  withFixture(
    {
      implemented: true,
      reviewStatus: "draft",
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) => error.includes('review_status is "draft"')),
      );
    },
  );
});

test("rejects multiple S#:T# markers in one title and polarity mismatches", () => {
  withFixture(
    {
      reviewStatus: "approved",
      testCases: [
        { id: "T1", layer: "function", polarity: "OK", covers: "B1", status: "implemented" },
        { id: "T2", layer: "function", polarity: "NG", covers: "B1", status: "implemented" },
      ],
      testFiles: [
        {
          path: "tests/functions/demo/demo.test.ts",
          content: `it("S1.1.1:T1 S1.1.1:T2 [OK] bundled markers", () => { expect(1).toBe(1); });`,
        },
      ],
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) => error.includes("claims 2 markers")),
      );
    },
  );

  withFixture(
    {
      implemented: true,
      polarity: "NG",
      testContent: `it("S1.1.1:T1 [OK] wrong polarity tag", () => { expect(1).toBe(1); });`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) => error.includes("must include [NG]")),
      );
    },
  );
});

test("rejects E2E tests with multiple page.goto calls or page.goto inside a loop", () => {
  withFixture(
    {
      implemented: true,
      layer: "e2e",
      polarity: "OK",
      testContent: `import { expect, test } from "../fixtures/medora.fixture";
      test("S1.1.1:T1 [OK] two navigations", async ({ page }) => {
        await page.goto("/a");
        await page.goto("/b");
        await expect(page).toHaveURL(/b/);
      });`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) => error.includes("2 page.goto calls")),
      );
    },
  );

  withFixture(
    {
      implemented: true,
      layer: "e2e",
      polarity: "NG",
      testContent: `import { expect, test } from "../fixtures/medora.fixture";
      test("S1.1.1:T1 [NG] loop navigation", async ({ page }) => {
        for (const id of ["a", "b"]) {
          await page.goto("/items/" + id);
          await expect(page).toHaveURL(/items/);
        }
      });`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) => error.includes("page.goto inside a loop")),
      );
    },
  );
});

test("supports retired tombstone rows without requiring markers or giving coverage", () => {
  withFixture(
    {
      reviewStatus: "approved",
      testCases: [
        { id: "T1", layer: "e2e", polarity: "—", covers: "—", scenario: "Retired legacy bundled test", oracle: "Superseded by T2", status: "retired" },
        { id: "T2", layer: "function", polarity: "OK", covers: "B1", scenario: "Atomic OK case", oracle: "Returns expected value", status: "implemented" },
      ],
      testFiles: [
        {
          path: "tests/functions/demo/demo.test.ts",
          content: `it.each(["a", "b"])("S1.1.1:T2 [OK] parameterized %s", (val) => { expect(val).toBeTruthy(); });`,
        },
      ],
    },
    ({ root }) => {
      assert.deepEqual(validateTestDesigns(root), []);
    },
  );
});

test("requires E2E specs to import test from medora.fixture instead of @playwright/test (T10)", () => {
  withFixture(
    {
      implemented: true,
      layer: "e2e",
      polarity: "OK",
      testContent: `import { expect, test } from "@playwright/test";
test("S1.1.1:T1 [OK] raw playwright test import", async ({ page }) => {
  await page.goto("/demo");
  await expect(page).toHaveURL(/demo/);
});`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) => error.includes("medora.fixture") && error.includes("T10")),
      );
    },
  );

  withFixture(
    {
      implemented: true,
      layer: "e2e",
      polarity: "OK",
      testContent: `import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures/medora.fixture";
test("S1.1.1:T1 [OK] fixture import with type-only playwright import", async ({ page }: { page: Page }) => {
  await page.goto("/demo");
  await expect(page).toHaveURL(/demo/);
});`,
    },
    ({ root }) => {
      assert.deepEqual(validateTestDesigns(root), []);
    },
  );
});

test("detects secondary page.goto duplicates/loops while allowing distinct actor contexts and rejects unmarked E2E tests in specced features", () => {
  withFixture(
    {
      implemented: true,
      layer: "e2e",
      polarity: "NG",
      testContent: `import { expect, test } from "../fixtures/medora.fixture";
test("S1.1.1:T1 [NG] two distinct actors each navigate once", async ({ page, browser }) => {
  const actor2Page = await browser.newPage();
  await page.goto("/a");
  await actor2Page.goto("/a");
  await expect(page).toHaveURL(/a/);
});`,
    },
    ({ root }) => {
      assert.deepEqual(validateTestDesigns(root), []);
    },
  );

  withFixture(
    {
      implemented: true,
      layer: "e2e",
      polarity: "NG",
      testContent: `import { expect, test } from "../fixtures/medora.fixture";
test("S1.1.1:T1 [NG] secondary page calls goto twice", async ({ browser }) => {
  const page2 = await browser.newPage();
  await page2.goto("/a");
  await page2.goto("/b");
  await expect(page2).toHaveURL(/b/);
});`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(errors.some((error) => error.includes("2 page.goto calls")));
    },
  );

  withFixture(
    {
      implemented: true,
      layer: "e2e",
      polarity: "OK",
      testFiles: [
        {
          path: "tests/e2e/demo/demo.spec.ts",
          content: `import { expect, test } from "../fixtures/medora.fixture";
test("S1.1.1:T1 [OK] marked test", async ({ page }) => {
  await page.goto("/demo");
  await expect(page).toHaveURL(/demo/);
});
test("[OK] unmarked test inside specced feature", async ({ page }) => {
  await page.goto("/demo");
  await expect(page).toHaveURL(/demo/);
});`,
        },
      ],
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) => error.includes("must claim exactly one S#:T# marker")),
      );
    },
  );
});

test("parses multi-line YAML paths lists in spec frontmatter and rejects missing files", () => {
  withFixture({}, ({ root, storyPath }) => {
    const validFile = path.join(root, "lib", "demo.ts");
    mkdirSync(path.dirname(validFile), { recursive: true });
    writeFileSync(validFile, "export const ok = true;\n");

    const updatedStory = readFileSync(storyPath, "utf8").replace(
      "status: as-is",
      "status: as-is\npaths:\n  - lib/demo.ts\n  - lib/missing.ts",
    );
    writeFileSync(storyPath, updatedStory);

    const errors = validateTestDesigns(root);
    assert.ok(
      errors.some((error) =>
        error.includes("listed source path does not exist (lib/missing.ts)"),
      ),
    );
    assert.ok(
      !errors.some((error) => error.includes("lib/demo.ts")),
    );
  });
});

test("errors on non-README markdown files under docs/specs missing valid story frontmatter", () => {
  withFixture({}, ({ root }) => {
    writeFileSync(
      path.join(root, "docs", "specs", "README.md"),
      "# Specs Index\n",
    );
    writeFileSync(
      path.join(root, "docs", "specs", "1_demo", "orphan_note.md"),
      "---\ntitle: Stray spec\n---\n\nMissing story field.\n",
    );

    const errors = validateTestDesigns(root);
    assert.ok(
      errors.some(
        (error) =>
          error.includes("orphan_note.md") && error.includes("story:"),
      ),
    );
    assert.ok(!errors.some((error) => error.includes("README.md")));
  });
});

test("rejects unconditional test.skip() and test.skip(true, ...) inside callbacks", () => {
  withFixture(
    {
      implemented: true,
      layer: "e2e",
      testContent: `import { expect, test } from "../fixtures/medora.fixture";
test("S1.1.1:T1 [OK] bare skip", async ({ page }) => {
  test.skip();
  await page.goto("/demo");
  await expect(page).toHaveURL(/demo/);
});`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) => error.includes("unconditional test.skip()")),
      );
    },
  );

  withFixture(
    {
      implemented: true,
      layer: "e2e",
      testContent: `import { expect, test } from "../fixtures/medora.fixture";
test("S1.1.1:T1 [OK] constant true skip", async ({ page }) => {
  test.skip(true, "temporarily disabled");
  await page.goto("/demo");
  await expect(page).toHaveURL(/demo/);
});`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) => error.includes("unconditional test.skip()")),
      );
    },
  );
});

test("requires at least one expect or assert call rather than arbitrary function calls", () => {
  withFixture(
    {
      implemented: true,
      testContent: `it("S1.1.1:T1 [OK] console only", () => { console.log("no assertion"); });`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(errors.some((error) => error.includes("no assertion")));
    },
  );

  withFixture(
    {
      implemented: true,
      testContent: `import assert from "node:assert/strict";
it("S1.1.1:T1 [OK] assert ok call", () => { assert.equal(1, 1); });`,
    },
    ({ root }) => {
      assert.deepEqual(validateTestDesigns(root), []);
    },
  );
});

test("requires positive medora.fixture test import and catches while/do-while/forEach/map and member goto", () => {
  withFixture(
    {
      implemented: true,
      layer: "e2e",
      testContent: `import { expect } from "@playwright/test";
import { test } from "./custom-wrapper";
test("S1.1.1:T1 [OK] custom wrapper without medora.fixture", async ({ page }) => {
  await page.goto("/demo");
  await expect(page).toHaveURL(/demo/);
});`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some(
          (error) =>
            error.includes("medora.fixture") && error.includes("T10"),
        ),
      );
    },
  );

  for (const snippet of [
    `let i = 0; while (i < 1) { i += 1; await page.goto("/a"); }`,
    `let i = 0; do { i += 1; await page.goto("/a"); } while (i < 1);`,
    `["/a", "/b"].forEach((u) => { void page.goto(u); });`,
    `await Promise.all(["/a", "/b"].map((u) => page.goto(u)));`,
  ]) {
    withFixture(
      {
        implemented: true,
        layer: "e2e",
        testContent: `import { expect, test } from "../fixtures/medora.fixture";
test("S1.1.1:T1 [OK] loop variant", async ({ page }) => {
  ${snippet}
  await expect(page).toHaveURL(/a/);
});`,
      },
      ({ root }) => {
        const errors = validateTestDesigns(root);
        assert.ok(
          errors.some((error) => error.includes("page.goto inside a loop")),
          `Expected loop error for snippet: ${snippet}`,
        );
      },
    );
  }

  withFixture(
    {
      implemented: true,
      layer: "e2e",
      testContent: `import { expect, test } from "../fixtures/medora.fixture";
test("S1.1.1:T1 [OK] member expression goto twice", async ({ page }) => {
  const ctx = { page };
  await ctx.page.goto("/a");
  await ctx.page.goto("/b");
  await expect(page).toHaveURL(/b/);
});`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some((error) => error.includes("2 page.goto calls")),
      );
    },
  );
});

test("enforces S2 walkthrough and mermaid block for active e2e cases only", () => {
  withFixture(
    {
      layer: "e2e",
      walkthroughs: "",
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some(
          (error) =>
            error.includes("T1") &&
            error.includes("Detailed case walkthroughs") &&
            error.includes("S2"),
        ),
      );
    },
  );

  withFixture(
    {
      layer: "e2e",
      walkthroughs: `### T1 — Missing mermaid diagram\n\n1. Open page.\n2. Assert heading.`,
    },
    ({ root }) => {
      const errors = validateTestDesigns(root);
      assert.ok(
        errors.some(
          (error) =>
            error.includes("T1") &&
            error.includes("mermaid") &&
            error.includes("S2"),
        ),
      );
    },
  );

  withFixture(
    {
      reviewStatus: "approved",
      testCases: [
        { id: "T1", layer: "e2e", polarity: "—", covers: "—", scenario: "Retired e2e", oracle: "Superseded", status: "retired" },
        { id: "T2", layer: "function", polarity: "OK", covers: "B1", scenario: "Replacement", oracle: "Passes", status: "planned" },
      ],
      walkthroughs: "",
    },
    ({ root }) => {
      assert.deepEqual(validateTestDesigns(root), []);
    },
  );
});
