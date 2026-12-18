import type { BrowserContext, Locator, Page, TestInfo } from "@playwright/test";

const decorated = new WeakSet<object>();
const pageCapturers = new WeakMap<
  Page,
  (action: string, targetLabel: string) => Promise<void>
>();

const UUID_SEGMENT_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAGE_NAVIGATION_METHODS = [
  "goto",
  "reload",
  "goBack",
  "goForward",
] as const;

const PAGE_INTERACTION_METHODS = [
  "click",
  "dblclick",
  "fill",
  "check",
  "uncheck",
  "selectOption",
  "press",
  "hover",
  "focus",
  "tap",
] as const;

const LOCATOR_FACTORY_METHODS = [
  "locator",
  "getByRole",
  "getByLabel",
  "getByText",
  "getByPlaceholder",
  "getByAltText",
  "getByTitle",
  "getByTestId",
] as const;

const LOCATOR_CHAIN_METHODS = [
  ...LOCATOR_FACTORY_METHODS,
  "first",
  "last",
  "nth",
  "filter",
  "and",
  "or",
] as const;

const LOCATOR_INTERACTION_METHODS = [
  "click",
  "dblclick",
  "fill",
  "clear",
  "type",
  "press",
  "pressSequentially",
  "check",
  "uncheck",
  "setChecked",
  "selectOption",
  "setInputFiles",
  "hover",
  "focus",
  "blur",
  "tap",
  "dragTo",
] as const;

function slugify(input: string, maxLength = 40): string {
  const normalized = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const trimmed = normalized.slice(0, maxLength).replace(/-+$/g, "");
  return trimmed || "step";
}

export function formatUrlLabel(rawUrl: unknown): string {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return "page";
  try {
    const parsed = new URL(rawUrl, "http://localhost");
    const segments = parsed.pathname
      .split("/")
      .filter((seg) => seg.length > 0 && !UUID_SEGMENT_RE.test(seg));
    return segments.length > 0 ? segments.join("-") : "home";
  } catch {
    return slugify(rawUrl, 32);
  }
}

function formatMatcher(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value instanceof RegExp) {
    return value.source
      .replace(/^\^|\$$/g, "")
      .replace(/\\s\+/g, " ")
      .replace(/\\s\*/g, " ")
      .replace(/\\[dDwWsS]/g, " ")
      .replace(/[\\()[\]{}|?*+]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

function describeLocatorFactory(
  method: string,
  args: unknown[],
  parentLabel?: string,
): string {
  if (method === "getByRole") {
    const role = typeof args[0] === "string" ? args[0] : "element";
    const opts =
      typeof args[1] === "object" && args[1] !== null
        ? (args[1] as { name?: unknown })
        : undefined;
    const nameLabel = opts?.name !== undefined ? formatMatcher(opts.name) : "";
    const label = nameLabel ? `${role} ${nameLabel}` : role;
    return parentLabel ? `${parentLabel} > ${label}` : label;
  }

  if (
    method === "getByLabel" ||
    method === "getByText" ||
    method === "getByPlaceholder" ||
    method === "getByAltText" ||
    method === "getByTitle" ||
    method === "getByTestId" ||
    method === "locator"
  ) {
    const detail = formatMatcher(args[0]) || method;
    return parentLabel ? `${parentLabel} > ${detail}` : detail;
  }

  if (method === "nth" && typeof args[0] === "number") {
    const base = parentLabel || "locator";
    return `${base} nth(${args[0]})`;
  }

  if (method === "first" || method === "last") {
    const base = parentLabel || "locator";
    return `${base} ${method}`;
  }

  return parentLabel || method;
}

function defineMethod(
  target: object,
  key: string,
  fn: (...args: unknown[]) => unknown,
): void {
  Object.defineProperty(target, key, {
    value: fn,
    configurable: true,
    writable: true,
  });
}

function getBoundMethod(
  target: object,
  key: string,
): ((...args: unknown[]) => unknown) | null {
  const candidate = Reflect.get(target, key);
  if (typeof candidate !== "function") return null;
  return candidate.bind(target) as (...args: unknown[]) => unknown;
}

/**
 * Decorates a Playwright Page (and Locators created from it) in-place so every
 * navigation and UI interaction captures a numbered full-page screenshot by
 * default during E2E runs (`T10`).
 */
export function instrumentPageForEvidence(
  page: Page,
  testInfo: TestInfo,
): Page {
  if (decorated.has(page)) return page;
  decorated.add(page);

  const rawScreenshot = page.screenshot.bind(page);
  let step = 0;
  let factoryDepth = 0;

  const capture = async (action: string, targetLabel: string): Promise<void> => {
    if (page.isClosed()) return;
    await page
      .evaluate(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          }),
      )
      .catch(() => {});
    if (page.isClosed()) return;

    step += 1;
    const prefix = String(step).padStart(2, "0");
    const cleanTarget = targetLabel.trim();
    const slug = slugify(cleanTarget ? `${action}-${cleanTarget}` : action, 40);
    const filePath = testInfo.outputPath(`${prefix}-${slug}.png`);

    try {
      await rawScreenshot({ path: filePath, fullPage: true });
      const attachmentName = cleanTarget
        ? `${prefix}. ${action} ${cleanTarget}`
        : `${prefix}. ${action}`;
      await testInfo.attach(attachmentName, {
        path: filePath,
        contentType: "image/png",
      });
    } catch {
      // Ignore transient capture errors when a click triggers an immediate redirect or close.
    }
  };
  pageCapturers.set(page, capture);

  const decorateLocator = (locator: Locator, label: string): Locator => {
    if (decorated.has(locator)) return locator;
    decorated.add(locator);

    for (const method of LOCATOR_CHAIN_METHODS) {
      const original = getBoundMethod(locator, method);
      if (!original) continue;
      defineMethod(locator, method, (...args: unknown[]) => {
        if (factoryDepth > 0) {
          return original(...args) as Locator;
        }
        factoryDepth += 1;
        let child: Locator;
        try {
          child = original(...args) as Locator;
        } finally {
          factoryDepth -= 1;
        }
        const childLabel = describeLocatorFactory(method, args, label);
        return decorateLocator(child, childLabel);
      });
    }

    for (const method of LOCATOR_INTERACTION_METHODS) {
      const original = getBoundMethod(locator, method);
      if (!original) continue;
      defineMethod(locator, method, async (...args: unknown[]) => {
        const result = await (original(...args) as Promise<unknown>);
        await capture(method, label);
        return result;
      });
    }

    return locator;
  };

  for (const method of PAGE_NAVIGATION_METHODS) {
    const original = getBoundMethod(page, method);
    if (!original) continue;
    defineMethod(page, method, async (...args: unknown[]) => {
      const result = await (original(...args) as Promise<unknown>);
      const label = method === "goto" ? formatUrlLabel(args[0]) : "page";
      await capture(method, label);
      return result;
    });
  }

  for (const method of PAGE_INTERACTION_METHODS) {
    const original = getBoundMethod(page, method);
    if (!original) continue;
    defineMethod(page, method, async (...args: unknown[]) => {
      const result = await (original(...args) as Promise<unknown>);
      const label = typeof args[0] === "string" ? args[0] : "page";
      await capture(method, label);
      return result;
    });
  }

  for (const method of LOCATOR_FACTORY_METHODS) {
    const original = getBoundMethod(page, method);
    if (!original) continue;
    defineMethod(page, method, (...args: unknown[]) => {
      if (factoryDepth > 0) {
        return original(...args) as Locator;
      }
      factoryDepth += 1;
      let loc: Locator;
      try {
        loc = original(...args) as Locator;
      } finally {
        factoryDepth -= 1;
      }
      const label = describeLocatorFactory(method, args);
      return decorateLocator(loc, label);
    });
  }

  return page;
}

/**
 * Decorates a Playwright BrowserContext so every Page created from it is also
 * instrumented for per-interaction evidence collection (`T10`).
 */
export function instrumentContextForEvidence(
  context: BrowserContext,
  testInfo: TestInfo,
): BrowserContext {
  if (decorated.has(context)) return context;
  decorated.add(context);

  const originalNewPage = getBoundMethod(context, "newPage");
  if (originalNewPage) {
    defineMethod(context, "newPage", async (...args: unknown[]) => {
      const newPage = (await (originalNewPage(...args) as Promise<Page>));
      return instrumentPageForEvidence(newPage, testInfo);
    });
  }

  return context;
}

/**
 * Captures a numbered full-page evidence screenshot on an instrumented Page for
 * custom navigation/interaction helpers (e.g. `window.location.assign`).
 */
export async function captureEvidenceSnapshot(
  page: Page,
  label: string,
  action = "navigate",
): Promise<void> {
  const capture = pageCapturers.get(page);
  if (!capture) return;
  await capture(action, label);
}
