import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

const localEnvFile = resolve(process.cwd(), ".env.local");
if (existsSync(localEnvFile)) {
  loadEnvFile(localEnvFile);
}

if (process.env.E2E_TEST_DATABASE === "1") {
  if (process.env.E2E_SUPABASE_URL) {
    process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.E2E_SUPABASE_URL;
  }
  if (process.env.E2E_SUPABASE_ANON_KEY) {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.E2E_SUPABASE_ANON_KEY;
  }
  if (process.env.E2E_SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_SERVICE_ROLE_KEY =
      process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
  }
}

if (
  process.env.RUN_SUPABASE_INTEGRATION === "1" &&
  process.env.E2E_ALLOW_REMOTE_SUPABASE !== "1" &&
  process.env.NEXT_PUBLIC_SUPABASE_URL
) {
  const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    throw new Error(
      `Refusing to run integration tests against non-local Supabase URL (${host}). Set E2E_ALLOW_REMOTE_SUPABASE=1 to override.`,
    );
  }
}

process.env.EMAIL_TRANSPORT = "sink";
delete process.env.GMAIL_REFRESH_TOKEN;

const nodeMajor = Number(process.versions.node.split(".")[0]);
const node20ExecArgv = nodeMajor === 20 ? ["--experimental-websocket"] : [];

export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      "server-only": new URL("./tests/mocks/server-only.ts", import.meta.url)
        .pathname,
    },
  },
  test: {
    environment: "node",
    globals: true,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    include: ["tests/integration/**/*.test.{ts,tsx}"],
    exclude: ["node_modules/**"],
    pool: "forks",
    poolOptions: {
      forks: {
        maxForks: 2,
        execArgv: node20ExecArgv,
      },
    },
  },
});
