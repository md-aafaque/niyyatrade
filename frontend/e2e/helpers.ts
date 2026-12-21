import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

/** Unique per run, so the suite can also run against a deployed environment. */
export const RUN_ID = `${Date.now()}${Math.floor(Math.random() * 1000)}`;

/**
 * Generated per run: no credential lives in the repo, and accounts the suite
 * creates on a deployed site can't be signed into by anyone else.
 */
export const PASSWORD = randomUUID();

export const VERDICT = /^(Compliant|Non-Compliant|Insufficient data)$/;

let accounts = 0;

/** Registers a fresh account (unique email per call) and lands on /portfolio. */
export async function registerNewUser(page: Page) {
  accounts += 1;
  await page.goto("/register");
  await page.getByLabel("Name").fill("E2E Trader");
  await page.getByLabel("Email").fill(`e2e+${RUN_ID}-${accounts}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm Password").fill(PASSWORD);
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/portfolio/);
}
