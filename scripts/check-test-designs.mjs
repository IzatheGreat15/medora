import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(SCRIPT_DIR, "..");
const TEST_DIRECTORIES = new Map([
  ["unit", "unit"],
  ["function", "functions"],
  ["frontend", "frontend"],
  ["integration", "integration"],
  ["api", "api"],
  ["e2e", "e2e"],
]);
const TEST_ID_PATTERN = /^T\d+$/;
const BEHAVIOR_ID_PATTERN = /^B\d+$/;
const STORY_ID_PATTERN = /^S\d+(?:\.\d+)*$/;
const MARKER_PATTERN = /\bS\d+\.\d+\.\d+:T\d+\b/g;
const POLARITY_TAG_PATTERN = /\[(OK|NG|OK-RECOVERY)\]/;
const VALID_POLARITIES = new Set(["OK", "NG", "OK-RECOVERY"]);
const VALID_STATUSES = new Set(["planned", "implemented", "retired"]);
const LOOP_ITERATION_METHODS = new Set(["forEach", "map"]);
const TEST_MODIFIERS = new Set([
  "skip",
  "only",
  "todo",
  "concurrent",
  "sequential",
  "fails",
]);

function listMarkdownFiles(directory) {
  if (!existsSync(directory)) return [];

  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...listMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

function listTestFiles(root) {
  const files = [];
  const visit = (current) => {
    if (!existsSync(current)) return;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        visit(fullPath);
      } else if (
        entry.isFile() &&
        /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry.name)
      ) {
        files.push(fullPath);
      }
    }
  };
  for (const dirName of new Set(TEST_DIRECTORIES.values())) {
    visit(path.join(root, "tests", dirName));
  }
  return files.sort();
}

function readFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return null;

  const fields = new Map();
  const lists = new Map();
  let currentListKey = null;

  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) {
      continue;
    }
    const field = line.match(/^([a-z][a-z0-9_-]*):\s*(.*?)\s*$/);
    if (field) {
      const key = field[1];
      const rawValue = field[2];
      fields.set(key, rawValue.replace(/^["']|["']$/g, ""));
      if (rawValue === "") {
        currentListKey = key;
        if (!lists.has(key)) lists.set(key, []);
      } else {
        currentListKey = null;
      }
      continue;
    }
    if (currentListKey) {
      const listItem = line.match(/^\s+-\s+(.+?)\s*$/);
      if (listItem) {
        lists.get(currentListKey).push(listItem[1].replace(/^["']|["']$/g, ""));
        continue;
      }
    }
    currentListKey = null;
  }
  return { fields, lists, end: match[0].length };
}

function getField(frontmatter, name) {
  return frontmatter?.fields.get(name) ?? "";
}

function parseFrontmatterPaths(frontmatter) {
  const multiLine = frontmatter?.lists?.get("paths");
  if (multiLine && multiLine.length > 0) {
    return multiLine.filter(Boolean);
  }
  const raw = getField(frontmatter, "paths").trim();
  if (!raw) return [];
  if (raw.startsWith("[") && raw.endsWith("]")) {
    const inner = raw.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(",")
      .map((item) => item.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
  }
  return [raw];
}

function replaceFrontmatterField(markdown, name, value) {
  const frontmatter = readFrontmatter(markdown);
  if (!frontmatter) return markdown;

  const before = markdown.slice(0, frontmatter.end);
  const after = markdown.slice(frontmatter.end);
  const pattern = new RegExp(`^${name}:.*$`, "m");
  return `${before.replace(pattern, `${name}: ${value}`)}${after}`;
}

function section(markdown, heading) {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const start = new RegExp(`^## ${escaped}\\s*$`, "m").exec(markdown);
  if (!start) return "";

  const contentStart = start.index + start[0].length;
  const nextHeading = /^## .+$/m.exec(markdown.slice(contentStart));
  const contentEnd = nextHeading
    ? contentStart + nextHeading.index
    : markdown.length;
  return markdown.slice(start.index, contentEnd).trim();
}

export function computeContractHash(storySpec) {
  const contract = [
    section(storySpec, "2. Requirements"),
    section(storySpec, "3. Behavior"),
    section(storySpec, "4. Test plan"),
  ];
  return createHash("sha256")
    .update(contract.join("\n---\n").replace(/\r\n/g, "\n").trim())
    .digest("hex");
}

function markdownRows(markdown, heading) {
  const body = section(markdown, heading);
  return body
    .split(/\r?\n/)
    .filter((line) => /^\s*\|/.test(line))
    .map((line) =>
      line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.trim()),
    )
    .filter((cells) => cells.length > 1 && !/^[-:\s]+$/.test(cells[0]));
}

function parseBehaviors(storySpec) {
  return markdownRows(storySpec, "3. Behavior")
    .map((cells) => cells[0])
    .filter((id) => BEHAVIOR_ID_PATTERN.test(id));
}

function parseTestCases(testDesign) {
  return markdownRows(testDesign, "Test cases").filter((cells) =>
    TEST_ID_PATTERN.test(cells[0] ?? ""),
  );
}

function parseTestDesignLink(storySpec) {
  const plan = section(storySpec, "4. Test plan");
  const links = [...plan.matchAll(/\[Test Design\]\(([^)]+)\)/g)];
  return links.length === 1 ? links[0][1] : "";
}

function storyIdFrom(markdown) {
  return getField(readFrontmatter(markdown), "story");
}

function collectStorySpecs(root, errors) {
  const specs = [];
  for (const file of listMarkdownFiles(path.join(root, "docs", "specs"))) {
    if (path.basename(file).toLowerCase() === "readme.md") continue;
    const storyId = storyIdFrom(readFileSync(file, "utf8")).trim();
    if (!STORY_ID_PATTERN.test(storyId)) {
      if (errors) {
        errors.push(
          `${file}: spec file must declare a valid YAML frontmatter "story:" ID (e.g., S1.1.1).`,
        );
      }
      continue;
    }
    specs.push(file);
  }
  return specs;
}

function extractWalkthroughsBody(markdown) {
  const headingPattern = /^## Detailed case walkthroughs(?:\s*\([^)]*\))?\s*$/gim;
  const chunks = [];
  let match;
  while ((match = headingPattern.exec(markdown)) !== null) {
    const contentStart = match.index + match[0].length;
    const nextHeading = /^## .+$/m.exec(markdown.slice(contentStart));
    const contentEnd = nextHeading
      ? contentStart + nextHeading.index
      : markdown.length;
    chunks.push(markdown.slice(contentStart, contentEnd));
  }
  return chunks.join("\n");
}

function walkthroughCaseBody(walkthroughsBody, testId) {
  if (!walkthroughsBody) return "";
  const escapedId = testId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const start = new RegExp(`^###\\s+${escapedId}(?:\\b|\\s|$).*$`, "m").exec(
    walkthroughsBody,
  );
  if (!start) return "";
  const contentStart = start.index + start[0].length;
  const nextHeading = /^###?\s+.+$/m.exec(
    walkthroughsBody.slice(contentStart),
  );
  const contentEnd = nextHeading
    ? contentStart + nextHeading.index
    : walkthroughsBody.length;
  return walkthroughsBody.slice(contentStart, contentEnd);
}

function expectedTestDesignPath(root, storySpecPath) {
  const relative = path.relative(
    path.join(root, "docs", "specs"),
    storySpecPath,
  );
  return path.join(root, "docs", "test_designs", relative);
}

function scriptKindFor(filePath) {
  if (filePath.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (filePath.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (filePath.endsWith(".js") || filePath.endsWith(".mjs") || filePath.endsWith(".cjs")) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function extractTitleText(node) {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (ts.isTemplateExpression(node)) {
    return (
      node.head.text +
      node.templateSpans.map((span) => ` ${span.literal.text}`).join("")
    );
  }
  return null;
}

function unwrapTestCallee(expr) {
  const modifiers = new Set();
  let current = expr;

  while (ts.isPropertyAccessExpression(current)) {
    const prop = current.name.text;
    if (TEST_MODIFIERS.has(prop)) {
      modifiers.add(prop);
      current = current.expression;
    } else {
      return null;
    }
  }

  if (ts.isIdentifier(current) && (current.text === "it" || current.text === "test")) {
    return { base: current.text, modifiers };
  }
  return null;
}

function classifyTestCall(node) {
  // Pattern 1: it.each(...)(title, fn) / test.each(...)(title, fn) / tagged template it.each`...`(title, fn)
  if (ts.isCallExpression(node.expression) || ts.isTaggedTemplateExpression(node.expression)) {
    const innerTarget = ts.isCallExpression(node.expression)
      ? node.expression.expression
      : node.expression.tag;
    if (
      ts.isPropertyAccessExpression(innerTarget) &&
      (innerTarget.name.text === "each" || innerTarget.name.text === "for")
    ) {
      const unwrapped = unwrapTestCallee(innerTarget.expression);
      if (unwrapped) {
        return { ...unwrapped, isEach: true };
      }
    }
    return null;
  }

  // Pattern 2: it(title, fn) / test.skip(title, fn) / test.todo(title)
  const unwrapped = unwrapTestCallee(node.expression);
  if (!unwrapped) return null;
  return { ...unwrapped, isEach: false };
}

function findCallbackArg(args) {
  for (let i = 1; i < args.length; i += 1) {
    const arg = args[i];
    if (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg)) {
      return arg;
    }
  }
  return null;
}

function rootCalleeIdentifier(expr) {
  let current = expr;
  while (ts.isPropertyAccessExpression(current) || ts.isCallExpression(current)) {
    current = current.expression;
  }
  return ts.isIdentifier(current) ? current.text : null;
}

function isAssertionCall(node) {
  const rootId = rootCalleeIdentifier(node.expression);
  return rootId === "expect" || rootId === "assert";
}

function isUnconditionalSkipCall(node) {
  if (
    !ts.isPropertyAccessExpression(node.expression) ||
    node.expression.name.text !== "skip" ||
    !ts.isIdentifier(node.expression.expression)
  ) {
    return false;
  }
  const receiver = node.expression.expression.text;
  if (receiver !== "test" && receiver !== "it" && receiver !== "base") {
    return false;
  }
  if (node.arguments.length === 0) return true;
  const firstArg = node.arguments[0];
  if (firstArg.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (
    ts.isStringLiteral(firstArg) ||
    ts.isNoSubstitutionTemplateLiteral(firstArg)
  ) {
    return true;
  }
  return (
    ts.isPrefixUnaryExpression(firstArg) &&
    firstArg.operator === ts.SyntaxKind.ExclamationToken &&
    firstArg.operand.kind === ts.SyntaxKind.FalseKeyword
  );
}

function inspectCallbackBody(callback, sourceFile) {
  let hasAssertion = false;
  let hasUnconditionalSkip = false;
  const gotoByReceiver = new Map();

  const visit = (node, inLoop) => {
    const isDirectLoop =
      ts.isForStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node);
    const nextInLoop = inLoop || isDirectLoop;

    if (ts.isCallExpression(node)) {
      if (isAssertionCall(node)) {
        hasAssertion = true;
      }
      if (isUnconditionalSkipCall(node)) {
        hasUnconditionalSkip = true;
      }
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "goto"
      ) {
        const receiver = node.expression.expression
          .getText(sourceFile)
          .replace(/\s+/g, "");
        const prev = gotoByReceiver.get(receiver) ?? { count: 0, inLoop: false };
        gotoByReceiver.set(receiver, {
          count: prev.count + 1,
          inLoop: prev.inLoop || nextInLoop,
        });
      }

      if (
        ts.isPropertyAccessExpression(node.expression) &&
        LOOP_ITERATION_METHODS.has(node.expression.name.text)
      ) {
        visit(node.expression, nextInLoop);
        for (const arg of node.arguments) {
          visit(arg, true);
        }
        return;
      }
    }

    ts.forEachChild(node, (child) => visit(child, nextInLoop));
  };

  visit(callback.body, false);
  let maxGotoCount = 0;
  let anyGotoInLoop = false;
  for (const entry of gotoByReceiver.values()) {
    if (entry.count > maxGotoCount) maxGotoCount = entry.count;
    if (entry.inLoop) anyGotoInLoop = true;
  }
  return {
    hasAssertion,
    hasUnconditionalSkip,
    pageGotoCount: maxGotoCount,
    pageGotoInLoop: anyGotoInLoop,
  };
}

export function hasRawPlaywrightTestImport(filePath) {
  const sourceText = readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(filePath),
  );

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    if (
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== "@playwright/test"
    ) {
      continue;
    }

    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;

    if (clause.name) return true;
    const bindings = clause.namedBindings;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) return true;
    if (
      ts.isNamedImports(bindings) &&
      bindings.elements.some((element) => {
        if (element.isTypeOnly) return false;
        const importedName = element.propertyName
          ? element.propertyName.text
          : element.name.text;
        return importedName === "test";
      })
    ) {
      return true;
    }
  }

  return false;
}

export function hasMedoraFixtureTestImport(filePath) {
  const sourceText = readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(filePath),
  );

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const modulePath = statement.moduleSpecifier.text.replace(/\\/g, "/");
    if (!/(?:^|\/)medora\.fixture(?:\.[cm]?[jt]sx?)?$/.test(modulePath)) {
      continue;
    }

    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;

    const bindings = clause.namedBindings;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) return true;
    if (
      ts.isNamedImports(bindings) &&
      bindings.elements.some((element) => {
        if (element.isTypeOnly) return false;
        const importedName = element.propertyName
          ? element.propertyName.text
          : element.name.text;
        return importedName === "test";
      })
    ) {
      return true;
    }
  }

  return false;
}

export function scanTestFileAst(filePath) {
  const sourceText = readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(filePath),
  );

  const blocks = [];

  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const info = classifyTestCall(node);
      if (info && node.arguments.length >= 1) {
        const title = extractTitleText(node.arguments[0]);
        const callback = findCallbackArg(node.arguments);
        const isTodo = info.modifiers.has("todo");

        // Require a string/template title AND either a callback or .todo.
        // This avoids misclassifying runtime `test.skip(!cond, "reason")` calls inside callbacks.
        if (title !== null && (callback !== null || isTodo)) {
          const bodyStats = callback
            ? inspectCallbackBody(callback, sourceFile)
            : {
                hasAssertion: false,
                hasUnconditionalSkip: false,
                pageGotoCount: 0,
                pageGotoInLoop: false,
              };

          blocks.push({
            filePath,
            title,
            markers: [...title.matchAll(MARKER_PATTERN)].map((m) => m[0]),
            isOnly: info.modifiers.has("only"),
            isSkipped: info.modifiers.has("skip") || isTodo,
            isTodo,
            isEach: info.isEach,
            ...bodyStats,
          });
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return blocks;
}

function isFileInsideDirectory(filePath, directory) {
  const relative = path.relative(path.resolve(directory), path.resolve(filePath));
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function validatePair(root, storySpecPath, errors, caseRegistry) {
  const storySpec = readFileSync(storySpecPath, "utf8");
  const storyFrontmatter = readFrontmatter(storySpec);
  const storyId = getField(storyFrontmatter, "story");
  const feature = getField(storyFrontmatter, "feature");
  const link = parseTestDesignLink(storySpec);

  for (const listedPath of parseFrontmatterPaths(storyFrontmatter)) {
    if (!existsSync(path.join(root, listedPath))) {
      errors.push(
        `${storySpecPath}: listed source path does not exist (${listedPath}).`,
      );
    }
  }

  if (!link) {
    errors.push(
      `${storySpecPath}: Section 4 must contain exactly one [Test Design](...) link.`,
    );
    return null;
  }
  if (/^(?:https?:|mailto:|#)/i.test(link)) {
    errors.push(
      `${storySpecPath}: Test Design link must be a local relative path.`,
    );
    return null;
  }

  const linkedPath = path.resolve(path.dirname(storySpecPath), link);
  const expectedPath = expectedTestDesignPath(root, storySpecPath);
  if (linkedPath !== expectedPath) {
    errors.push(
      `${storySpecPath}: Test Design link must target ${path.relative(root, expectedPath).replace(/\\/g, "/")}.`,
    );
    return null;
  }
  if (!existsSync(linkedPath)) {
    errors.push(
      `${storySpecPath}: linked Test Design does not exist (${link}).`,
    );
    return null;
  }

  const testDesign = readFileSync(linkedPath, "utf8");
  const testFrontmatter = readFrontmatter(testDesign);
  if (!testFrontmatter) {
    errors.push(`${linkedPath}: missing YAML frontmatter.`);
    return linkedPath;
  }

  if (getField(testFrontmatter, "story") !== storyId) {
    errors.push(`${linkedPath}: story ID does not match ${storyId}.`);
  }
  if (getField(testFrontmatter, "feature") !== feature) {
    errors.push(`${linkedPath}: feature slug does not match ${feature}.`);
  }

  const sourceSpec = getField(testFrontmatter, "source_spec");
  const resolvedSource = path.resolve(path.dirname(linkedPath), sourceSpec);
  if (!sourceSpec || resolvedSource !== storySpecPath) {
    errors.push(
      `${linkedPath}: source_spec must point back to ${path.relative(root, storySpecPath).replace(/\\/g, "/")}.`,
    );
  }

  const expectedHash = computeContractHash(storySpec);
  const actualHash = getField(testFrontmatter, "contract_hash");
  if (actualHash !== expectedHash) {
    errors.push(
      `${linkedPath}: contract hash is stale; update the Test Design, then run pnpm test:design:stamp.`,
    );
  }

  const reviewStatus = getField(testFrontmatter, "review_status");
  if (!["draft", "approved"].includes(reviewStatus)) {
    errors.push(`${linkedPath}: review_status must be draft or approved.`);
  }

  const behaviorIds = parseBehaviors(storySpec);
  const behaviorSet = new Set(behaviorIds);
  const cases = parseTestCases(testDesign);
  const walkthroughsBody = extractWalkthroughsBody(testDesign);
  const testIds = new Set();
  const coveredBehaviors = new Set();

  for (const cells of cases) {
    if (cells.length < 7) {
      errors.push(
        `${linkedPath}: ${cells[0] ?? "row"} must have 7 columns (T ID | Layer | Polarity | Covers | Scenario / Input | Expected Oracle | Status).`,
      );
      continue;
    }

    const [testId, layer, polarity, covers, scenario, oracle, status] = cells;
    if (testIds.has(testId)) {
      errors.push(`${linkedPath}: duplicate test ID ${testId}.`);
    }
    testIds.add(testId);

    if (!VALID_STATUSES.has(status)) {
      errors.push(
        `${linkedPath}: ${testId} status must be planned, implemented, or retired (got "${status}").`,
      );
      continue;
    }

    const fullId = `${storyId}:${testId}`;
    if (status === "retired") {
      caseRegistry.set(fullId, {
        storyId,
        testId,
        feature,
        layer,
        polarity,
        status: "retired",
        linkedPath,
      });
      continue;
    }

    if (!TEST_DIRECTORIES.has(layer)) {
      errors.push(`${linkedPath}: ${testId} has invalid test layer "${layer}".`);
    }
    if (!VALID_POLARITIES.has(polarity)) {
      errors.push(
        `${linkedPath}: ${testId} has invalid polarity "${polarity}" (must be OK, NG, or OK-RECOVERY).`,
      );
    }
    if (!scenario || scenario === "—" || !oracle || oracle === "—") {
      errors.push(
        `${linkedPath}: ${testId} needs non-empty Scenario / Input and Expected Oracle.`,
      );
    }

    const mappedBehaviors = covers.match(/\bB\d+\b/g) ?? [];
    if (!mappedBehaviors.length) {
      errors.push(
        `${linkedPath}: ${testId} must map to at least one behavior ID.`,
      );
    }
    for (const behaviorId of mappedBehaviors) {
      if (!behaviorSet.has(behaviorId)) {
        errors.push(
          `${linkedPath}: ${testId} references unknown behavior ${behaviorId}.`,
        );
      } else {
        coveredBehaviors.add(behaviorId);
      }
    }

    if (status === "implemented") {
      if (reviewStatus !== "approved") {
        errors.push(
          `${linkedPath}: ${testId} is marked implemented but review_status is "${reviewStatus}" (must be approved).`,
        );
      }
      const staleWalkthrough = new RegExp(
        `^###\\s+${testId}\\b.*\\(planned\\)`,
        "mi",
      );
      if (staleWalkthrough.test(testDesign)) {
        errors.push(
          `${linkedPath}: ${testId} is marked implemented but its walkthrough heading still says (planned).`,
        );
      }
    }

    if (layer === "e2e") {
      const caseWalkthrough = walkthroughCaseBody(walkthroughsBody, testId);
      if (!caseWalkthrough) {
        errors.push(
          `${linkedPath}: active e2e case ${testId} requires a ### ${testId} walkthrough under ## Detailed case walkthroughs (S2).`,
        );
      } else if (!/```mermaid\b[\s\S]*?```/i.test(caseWalkthrough)) {
        errors.push(
          `${linkedPath}: active e2e case ${testId} walkthrough under ## Detailed case walkthroughs must include a \`\`\`mermaid block (S2).`,
        );
      }
    }

    caseRegistry.set(fullId, {
      storyId,
      testId,
      feature,
      layer,
      polarity,
      status,
      linkedPath,
    });
  }

  const untestedRows = markdownRows(testDesign, "Explicitly untested behaviors");
  const justifiedBehaviors = new Set(
    untestedRows
      .filter((cells) => BEHAVIOR_ID_PATTERN.test(cells[0] ?? ""))
      .map((cells) => cells[0]),
  );
  if (justifiedBehaviors.size > 0 && reviewStatus !== "approved") {
    errors.push(
      `${linkedPath}: behavior exclusions require an approved Test Design.`,
    );
  }
  for (const cells of untestedRows) {
    if (!BEHAVIOR_ID_PATTERN.test(cells[0] ?? "")) continue;
    if (!cells[1] || !cells[2] || cells[1] === "—" || cells[2] === "—") {
      errors.push(
        `${linkedPath}: untested behavior ${cells[0]} needs a reason and human approver.`,
      );
    }
    if (coveredBehaviors.has(cells[0])) {
      errors.push(
        `${linkedPath}: ${cells[0]} is both tested and listed as untested.`,
      );
    }
  }

  for (const behaviorId of behaviorIds) {
    if (!coveredBehaviors.has(behaviorId) && !justifiedBehaviors.has(behaviorId)) {
      errors.push(
        `${linkedPath}: ${behaviorId} has no test case or explicit exclusion.`,
      );
    }
  }

  return linkedPath;
}

function validateTestFilesAst(root, caseRegistry, errors) {
  const testFiles = listTestFiles(root);
  const e2eRoot = path.join(root, "tests", "e2e");
  const claimedMarkers = new Map();
  const speccedFeatures = new Set(
    [...caseRegistry.values()].map((designCase) => designCase.feature).filter(Boolean),
  );

  for (const filePath of testFiles) {
    const isE2eFile = isFileInsideDirectory(filePath, e2eRoot);
    if (
      isE2eFile &&
      (hasRawPlaywrightTestImport(filePath) ||
        !hasMedoraFixtureTestImport(filePath))
    ) {
      errors.push(
        `${filePath}: E2E spec must import \`test\` from \`tests/e2e/fixtures/medora.fixture\` (not \`@playwright/test\`) so per-interaction evidence capture (T10) applies.`,
      );
    }
    const blocks = scanTestFileAst(filePath);

    for (const block of blocks) {
      if (block.isOnly) {
        errors.push(
          `${filePath}: forbidden .only modifier on test "${block.title}".`,
        );
      }

      if (!block.isSkipped && block.hasUnconditionalSkip) {
        errors.push(
          `${filePath}: test "${block.title}" contains an unconditional test.skip() inside its callback (use conditional test.skip(cond, reason) only for runtime environment guards).`,
        );
      }

      if (!block.isSkipped && !block.hasAssertion) {
        errors.push(
          `${filePath}: test "${block.title}" has an empty body or no assertion (must contain at least one expect(...) or assert.*(...) call).`,
        );
      }

      if (block.markers.length === 0) {
        if (isE2eFile && !block.isSkipped) {
          const relFromE2e = path.relative(e2eRoot, filePath);
          const featureDir = relFromE2e.split(path.sep)[0];
          if (speccedFeatures.has(featureDir)) {
            errors.push(
              `${filePath}: E2E test "${block.title}" in specced feature "${featureDir}" must claim exactly one S#:T# marker (T7).`,
            );
          }
          const polarityMatch = block.title.match(POLARITY_TAG_PATTERN);
          const polarity = polarityMatch ? polarityMatch[1] : "";
          if (
            (block.pageGotoCount > 1 || block.pageGotoInLoop) &&
            polarity !== "OK-RECOVERY"
          ) {
            errors.push(
              `${filePath}: E2E test "${block.title}" has ${block.pageGotoInLoop ? "page.goto inside a loop" : `${block.pageGotoCount} page.goto calls`} (max 1 unless Polarity is OK-RECOVERY).`,
            );
          }
        }
        continue;
      }

      if (block.markers.length > 1) {
        errors.push(
          `${filePath}: test "${block.title}" claims ${block.markers.length} markers (${block.markers.join(", ")}); at most 1 S#:T# marker per test is allowed.`,
        );
        continue;
      }

      const marker = block.markers[0];

      if (block.isSkipped) {
        continue;
      }

      if (claimedMarkers.has(marker)) {
        errors.push(
          `${filePath}: duplicate test claim for ${marker} (already claimed in ${claimedMarkers.get(marker)}).`,
        );
        continue;
      }
      claimedMarkers.set(marker, filePath);

      const designCase = caseRegistry.get(marker);
      if (!designCase) {
        errors.push(
          `${filePath}: ${marker} does not match any case in docs/test_designs/.`,
        );
        continue;
      }

      if (designCase.status === "retired") {
        errors.push(
          `${filePath}: ${marker} is retired in ${designCase.linkedPath} and must not be claimed.`,
        );
        continue;
      }

      if (designCase.status !== "implemented") {
        errors.push(
          `${filePath}: ${marker} is marked "${designCase.status}" in ${designCase.linkedPath} (expected "implemented").`,
        );
      }

      const expectedSubdir = TEST_DIRECTORIES.get(designCase.layer);
      if (expectedSubdir) {
        const expectedDir = path.join(
          root,
          "tests",
          expectedSubdir,
          designCase.feature,
        );
        if (!isFileInsideDirectory(filePath, expectedDir)) {
          errors.push(
            `${filePath}: ${marker} must live under tests/${expectedSubdir}/${designCase.feature}/.`,
          );
        }
      }

      const polarityMatch = block.title.match(POLARITY_TAG_PATTERN);
      if (!polarityMatch || polarityMatch[1] !== designCase.polarity) {
        errors.push(
          `${filePath}: ${marker} title "${block.title}" must include [${designCase.polarity}] matching its Test Design polarity.`,
        );
      }

      if (
        (isE2eFile || designCase.layer === "e2e") &&
        (block.pageGotoCount > 1 || block.pageGotoInLoop) &&
        designCase.polarity !== "OK-RECOVERY"
      ) {
        errors.push(
          `${filePath}: ${marker} E2E test has ${block.pageGotoInLoop ? "page.goto inside a loop" : `${block.pageGotoCount} page.goto calls`} (max 1 unless Polarity is OK-RECOVERY).`,
        );
      }
    }
  }

  for (const [marker, designCase] of caseRegistry.entries()) {
    if (
      designCase.status === "implemented" &&
      TEST_DIRECTORIES.has(designCase.layer) &&
      !claimedMarkers.has(marker)
    ) {
      errors.push(
        `${designCase.linkedPath}: ${designCase.testId} is marked implemented but no active test block claiming ${marker} was found under tests/${TEST_DIRECTORIES.get(designCase.layer)}/${designCase.feature}/.`,
      );
    }
  }
}

export function validateTestDesigns(root = DEFAULT_ROOT) {
  const errors = [];
  const storySpecs = collectStorySpecs(root, errors);
  const linkedDesigns = new Set();
  const caseRegistry = new Map();

  if (storySpecs.length === 0 && errors.length === 0) {
    errors.push("No story specs found under docs/specs/.");
    return errors;
  }

  for (const storySpecPath of storySpecs) {
    const linked = validatePair(root, storySpecPath, errors, caseRegistry);
    if (linked) linkedDesigns.add(path.resolve(linked));
  }

  for (const designPath of listMarkdownFiles(
    path.join(root, "docs", "test_designs"),
  )) {
    if (!linkedDesigns.has(path.resolve(designPath))) {
      errors.push(
        `${designPath}: orphan Test Design; link it from its story spec.`,
      );
    }
  }

  validateTestFilesAst(root, caseRegistry, errors);

  return errors;
}

export function stampTestDesigns(root = DEFAULT_ROOT) {
  const errors = [];
  const storySpecs = collectStorySpecs(root, errors);
  let updated = 0;

  for (const storySpecPath of storySpecs) {
    const storySpec = readFileSync(storySpecPath, "utf8");
    const link = parseTestDesignLink(storySpec);
    if (!link || /^(?:https?:|mailto:|#)/i.test(link)) {
      errors.push(
        `${storySpecPath}: cannot find a local Test Design link to stamp.`,
      );
      continue;
    }

    const testDesignPath = path.resolve(path.dirname(storySpecPath), link);
    if (!existsSync(testDesignPath)) {
      errors.push(
        `${storySpecPath}: linked Test Design does not exist (${link}).`,
      );
      continue;
    }

    const testDesign = readFileSync(testDesignPath, "utf8");
    const currentHash = getField(readFrontmatter(testDesign), "contract_hash");
    const nextHash = computeContractHash(storySpec);
    if (currentHash === nextHash) continue;

    let updatedDesign = replaceFrontmatterField(
      testDesign,
      "contract_hash",
      nextHash,
    );
    if (getField(readFrontmatter(testDesign), "review_status") === "approved") {
      updatedDesign = replaceFrontmatterField(
        updatedDesign,
        "review_status",
        "draft",
      );
    }
    writeFileSync(testDesignPath, updatedDesign, "utf8");
    updated += 1;
  }

  return { errors, updated };
}

function main() {
  const root = process.argv.includes("--root")
    ? path.resolve(process.argv[process.argv.indexOf("--root") + 1] ?? "")
    : DEFAULT_ROOT;
  if (process.argv.includes("--stamp")) {
    const result = stampTestDesigns(root);
    for (const error of result.errors) console.error(`ERROR ${error}`);
    if (result.errors.length) process.exitCode = 1;
    else console.log(`Updated ${result.updated} Test Design fingerprint(s).`);
    return;
  }

  const errors = validateTestDesigns(root);
  for (const error of errors) console.error(`ERROR ${error}`);
  if (errors.length) {
    console.error(`Test Design check failed with ${errors.length} issue(s).`);
    process.exitCode = 1;
  } else {
    console.log(
      "Test Design links, behavior coverage, AST traceability, and freshness are valid.",
    );
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
