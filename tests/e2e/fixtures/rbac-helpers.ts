import type { Page } from "@playwright/test";
import { captureEvidenceSnapshot, formatUrlLabel } from "./evidence";
import { expect } from "./medora.fixture";

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function signInAs(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel(/Email address/i).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 25_000 });
}

export async function openSettingsSubmenu(
  page: Page,
  linkName: RegExp,
): Promise<void> {
  await page.getByRole("button", { name: /Expand Settings/i }).click();
  await page.getByRole("link", { name: linkName }).click();
}

export async function navigateDirectly(
  page: Page,
  path: string,
): Promise<void> {
  await Promise.all([
    page.waitForURL(
      (url) => url.pathname === path || url.pathname.startsWith(path),
      { timeout: 45_000, waitUntil: "domcontentloaded" },
    ),
    page.evaluate((targetPath) => {
      window.location.assign(targetPath);
    }, path),
  ]);
  await captureEvidenceSnapshot(page, formatUrlLabel(path));
}
