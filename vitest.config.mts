import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { HtmlEvidenceReporter } from "./tests/reporters/html-evidence-reporter";

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  resolve: {
    alias: {
      "server-only": new URL("./tests/mocks/server-only.ts", import.meta.url)
        .pathname,
    },
  },
  test: {
    environment: "node",
    environmentMatchGlobs: [
      ["tests/frontend/**", "jsdom"],
      ["tests/{unit,functions}/**", "node"],
    ],
    globals: true,
    testTimeout: 20_000,
    setupFiles: ["./tests/setup.ts"],
    include: [
      "tests/unit/**/*.test.{ts,tsx}",
      "tests/functions/**/*.test.{ts,tsx}",
      "tests/frontend/**/*.test.{ts,tsx}",
    ],
    exclude: ["tests/integration/**", "tests/api/**", "tests/e2e/**", "node_modules/**"],
    reporters: [
      "default",
      "json",
      "junit",
      new HtmlEvidenceReporter({
        outputFile: "test-evidence-pilot/vitest/report.html",
        title: "Medora Vitest Report (Unit / Function / Frontend)",
      }),
    ],
    outputFile: {
      json: "test-evidence-pilot/vitest/results.json",
      junit: "test-evidence-pilot/vitest/junit.xml",
    },
  },
});
