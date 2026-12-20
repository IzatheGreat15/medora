import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { defineConfig, devices } from "@playwright/test";

const localEnvFile = resolve(process.cwd(), ".env.local");
if (existsSync(localEnvFile)) {
  loadEnvFile(localEnvFile);
}

const initialPublicSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const e2eDatabaseEnabled = process.env.E2E_TEST_DATABASE === "1";
const e2eSupabaseUrl = process.env.E2E_SUPABASE_URL;
const e2eSupabaseServiceRoleKey =
  process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;

if (e2eDatabaseEnabled) {
  const nodeMajorVersion = Number(process.versions.node.split(".")[0]);
  if (
    nodeMajorVersion === 20 &&
    !process.env.NODE_OPTIONS?.includes("--experimental-websocket")
  ) {
    process.env.NODE_OPTIONS = [
      process.env.NODE_OPTIONS,
      "--experimental-websocket",
    ]
      .filter(Boolean)
      .join(" ");
  }

  if (!e2eSupabaseUrl || !e2eSupabaseServiceRoleKey) {
    throw new Error(
      "E2E_TEST_DATABASE=1 requires E2E_SUPABASE_URL and E2E_SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  const supabaseUrl = new URL(e2eSupabaseUrl);
  const isLoopback = ["localhost", "127.0.0.1", "::1"].includes(
    supabaseUrl.hostname,
  );

  if (!isLoopback && process.env.E2E_ALLOW_REMOTE_SUPABASE !== "1") {
    throw new Error(
      "Remote E2E Supabase use requires explicit opt-in via E2E_ALLOW_REMOTE_SUPABASE=1.",
    );
  }

  const e2eSupabaseAnonKey = process.env.E2E_SUPABASE_ANON_KEY;
  if (e2eSupabaseAnonKey) {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = e2eSupabaseAnonKey;
  } else if (
    !initialPublicSupabaseUrl ||
    new URL(initialPublicSupabaseUrl).origin !== supabaseUrl.origin ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    throw new Error(
      "E2E_SUPABASE_URL origin differs from NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY is missing; set E2E_SUPABASE_ANON_KEY.",
    );
  }

  process.env.NEXT_PUBLIC_SUPABASE_URL = supabaseUrl.origin;
  process.env.SUPABASE_SERVICE_ROLE_KEY = e2eSupabaseServiceRoleKey;
}

if (process.env.E2E_ALLOW_LIVE_GMAIL !== "1") {
  process.env.EMAIL_TRANSPORT = "sink";
  process.env.GMAIL_REFRESH_TOKEN = "";
}

const webServerEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  ),
);
if (process.env.E2E_ALLOW_LIVE_GMAIL !== "1") {
  webServerEnv.EMAIL_TRANSPORT = "sink";
  webServerEnv.GMAIL_REFRESH_TOKEN = "";
}

const e2ePort = process.env.PLAYWRIGHT_PORT ?? "3100";
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${e2ePort}`;
const useBuiltServer =
  Boolean(process.env.CI) || process.env.PLAYWRIGHT_USE_BUILD === "1";
const chromiumExecutablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: "./tests",
  testMatch: ["tests/api/**/*.spec.ts", "tests/e2e/**/*.spec.ts"],
  outputDir: "test-evidence-pilot/playwright-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [
    [process.env.CI ? "github" : "list"],
    ["html", { outputFolder: "test-evidence-pilot/playwright-report", open: "never" }],
    ["json", { outputFile: "test-evidence-pilot/playwright-results/results.json" }],
  ],
  use: {
    baseURL,
    trace: "on-first-retry",
    ...(chromiumExecutablePath
      ? { launchOptions: { executablePath: chromiumExecutablePath } }
      : {}),
  },
  projects: [
    { name: "api", testMatch: "tests/api/**/*.spec.ts" },
    {
      name: "e2e",
      testMatch: "tests/e2e/**/*.spec.ts",
      workers: 2,
      timeout: 60_000,
      expect: {
        timeout: 15_000,
      },
      use: {
        ...devices["Desktop Chrome"],
        screenshot: "on",
        trace: "on",
      },
    },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: useBuiltServer
          ? `pnpm exec next start -p ${e2ePort}`
          : `pnpm exec next dev -p ${e2ePort}`,
        url: baseURL,
        reuseExistingServer: process.env.PLAYWRIGHT_REUSE_SERVER === "1",
        timeout: 120_000,
        env: webServerEnv,
      },
});
