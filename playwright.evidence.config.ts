import { defineConfig } from "@playwright/test";
import baseConfig from "./playwright.config";

process.env.E2E_EVIDENCE_PILOT = "1";

export default defineConfig(baseConfig, {
  outputDir: "test-evidence-pilot/playwright-results",
  reporter: [
    ["list"],
    ["html", { outputFolder: "test-evidence-pilot/playwright-report", open: "never" }],
  ],
});
