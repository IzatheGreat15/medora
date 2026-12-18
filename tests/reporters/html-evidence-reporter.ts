import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import type { Reporter, TestCase, TestModule, TestRunEndReason } from "vitest/node";

export interface HtmlEvidenceReporterOptions {
  outputFile: string;
  title?: string;
}

interface SerializedErrorLike {
  message?: string;
  stack?: string;
  name?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return "0 ms";
  }
  if (ms < 1000) {
    return `${Math.round(ms)} ms`;
  }
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatErrors(errors: ReadonlyArray<SerializedErrorLike> | undefined): string {
  if (!errors || errors.length === 0) {
    return "";
  }
  const blocks = errors.map((err) => {
    const header = [err.name, err.message].filter(Boolean).join(": ");
    const body = err.stack && err.stack !== header ? `${header}\n${err.stack}` : header || String(err);
    return `<pre class="err">${escapeHtml(body)}</pre>`;
  });
  return blocks.join("");
}

function statusBadge(state: string): string {
  const safeState = escapeHtml(state);
  return `<span class="badge badge-${safeState}">${safeState.toUpperCase()}</span>`;
}

export class HtmlEvidenceReporter implements Reporter {
  private readonly outputFile: string;
  private readonly title: string;

  constructor(options: HtmlEvidenceReporterOptions) {
    this.outputFile = options.outputFile;
    this.title = options.title ?? "Medora Vitest Evidence Report";
  }

  onTestRunEnd(
    testModules: ReadonlyArray<TestModule>,
    unhandledErrors: ReadonlyArray<SerializedErrorLike>,
    reason: TestRunEndReason,
  ): void {
    const cwd = process.cwd();
    const resolvedPath = resolve(cwd, this.outputFile);

    let total = 0;
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    let pending = 0;
    let totalDurationMs = 0;

    const moduleSections = testModules.map((mod) => {
      const relPath = relative(cwd, mod.moduleId).replaceAll("\\", "/");
      const tests: TestCase[] = Array.from(mod.children.allTests());
      const moduleErrors = mod.errors() as ReadonlyArray<SerializedErrorLike>;
      const modDuration = mod.diagnostic().duration ?? 0;
      totalDurationMs += modDuration;

      let modPassed = 0;
      let modFailed = 0;
      let modSkipped = 0;

      const rows = tests
        .map((tc) => {
          const result = tc.result();
          const state = result.state;
          const duration = tc.diagnostic()?.duration ?? 0;

          total += 1;
          if (state === "passed") {
            passed += 1;
            modPassed += 1;
          } else if (state === "failed") {
            failed += 1;
            modFailed += 1;
          } else if (state === "skipped") {
            skipped += 1;
            modSkipped += 1;
          } else {
            pending += 1;
          }

          const errorHtml =
            state === "failed"
              ? formatErrors(result.errors as ReadonlyArray<SerializedErrorLike>)
              : "";

          return `<tr>
            <td class="col-status">${statusBadge(state)}</td>
            <td class="col-name">${escapeHtml(tc.fullName)}${errorHtml}</td>
            <td class="col-dur">${escapeHtml(formatDuration(duration))}</td>
          </tr>`;
        })
        .join("\n");

      const moduleErrorHtml = formatErrors(moduleErrors);
      const summaryLabel = `${modPassed} passed, ${modFailed} failed, ${modSkipped} skipped (${formatDuration(modDuration)})`;
      const hasFailure = modFailed > 0 || moduleErrors.length > 0;

      return `<details open class="module${hasFailure ? " module-failed" : ""}">
        <summary>
          <span class="module-path">${escapeHtml(relPath)}</span>
          <span class="module-meta">${escapeHtml(summaryLabel)}</span>
        </summary>
        ${moduleErrorHtml}
        <table>
          <thead>
            <tr>
              <th>Status</th>
              <th>Test Case</th>
              <th>Duration</th>
            </tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="3" class="empty">No test cases recorded in this module.</td></tr>'}
          </tbody>
        </table>
      </details>`;
    });

    const unhandledHtml =
      unhandledErrors.length > 0
        ? `<section class="unhandled">
            <h2>Unhandled Errors (${unhandledErrors.length})</h2>
            ${formatErrors(unhandledErrors)}
          </section>`
        : "";

    const timestamp = new Date().toISOString();
    const overallStatus =
      failed > 0 || unhandledErrors.length > 0 || reason !== "passed"
        ? "failed"
        : "passed";

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(this.title)}</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f8fafc;
      --card: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #475569;
      --pass-bg: #dcfce7;
      --pass-fg: #166534;
      --fail-bg: #fee2e2;
      --fail-fg: #991b1b;
      --skip-bg: #fef9c3;
      --skip-fg: #854d0e;
      --pend-bg: #e2e8f0;
      --pend-fg: #334155;
    }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    header {
      margin-bottom: 20px;
    }
    h1 {
      margin: 0 0 6px;
      font-size: 1.35rem;
    }
    .meta {
      color: var(--muted);
      font-size: 0.9rem;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px 14px;
    }
    .card-label {
      font-size: 0.78rem;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .card-value {
      font-size: 1.35rem;
      font-weight: 700;
      margin-top: 2px;
    }
    details.module {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 8px;
      margin-bottom: 12px;
      overflow: hidden;
    }
    details.module.module-failed {
      border-color: #fca5a5;
    }
    summary {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 10px 14px;
      cursor: pointer;
      background: #f1f5f9;
      font-weight: 600;
      font-size: 0.92rem;
    }
    .module-meta {
      color: var(--muted);
      font-weight: 500;
      font-size: 0.84rem;
      white-space: nowrap;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.88rem;
    }
    th, td {
      padding: 8px 14px;
      border-top: 1px solid var(--border);
      text-align: left;
      vertical-align: top;
    }
    th {
      color: var(--muted);
      font-weight: 600;
      font-size: 0.78rem;
      text-transform: uppercase;
    }
    .col-status { width: 96px; }
    .col-dur { width: 96px; text-align: right; color: var(--muted); white-space: nowrap; }
    th:last-child { text-align: right; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 9999px;
      font-size: 0.72rem;
      font-weight: 700;
    }
    .badge-passed { background: var(--pass-bg); color: var(--pass-fg); }
    .badge-failed { background: var(--fail-bg); color: var(--fail-fg); }
    .badge-skipped { background: var(--skip-bg); color: var(--skip-fg); }
    .badge-pending { background: var(--pend-bg); color: var(--pend-fg); }
    .err {
      margin: 8px 0 0;
      padding: 10px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      border-radius: 6px;
      color: #7f1d1d;
      font-size: 0.8rem;
      overflow-x: auto;
      white-space: pre-wrap;
    }
    .unhandled {
      background: var(--card);
      border: 1px solid #fca5a5;
      border-radius: 8px;
      padding: 14px;
      margin-bottom: 16px;
    }
    .empty {
      color: var(--muted);
      font-style: italic;
    }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(this.title)}</h1>
    <div class="meta">
      Run status: ${statusBadge(overallStatus)} &middot;
      Reason: <code>${escapeHtml(reason)}</code> &middot;
      Generated: <code>${escapeHtml(timestamp)}</code> &middot;
      Files: <strong>${testModules.length}</strong>
    </div>
  </header>

  <section class="summary-grid">
    <div class="card"><div class="card-label">Total</div><div class="card-value">${total}</div></div>
    <div class="card"><div class="card-label">Passed</div><div class="card-value">${passed}</div></div>
    <div class="card"><div class="card-label">Failed</div><div class="card-value">${failed}</div></div>
    <div class="card"><div class="card-label">Skipped</div><div class="card-value">${skipped}</div></div>
    <div class="card"><div class="card-label">Pending</div><div class="card-value">${pending}</div></div>
    <div class="card"><div class="card-label">Duration</div><div class="card-value">${escapeHtml(formatDuration(totalDurationMs))}</div></div>
  </section>

  ${unhandledHtml}

  <main>
    ${moduleSections.join("\n") || '<div class="card empty">No test modules executed.</div>'}
  </main>
</body>
</html>
`;

    mkdirSync(dirname(resolvedPath), { recursive: true });
    writeFileSync(resolvedPath, html, "utf8");
  }
}
