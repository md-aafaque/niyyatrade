import { test, expect } from "@playwright/test";
import { RUN_ID, registerNewUser } from "./helpers";

test.describe("Custom framework builder", () => {
  test("guests are asked to sign in", async ({ page }) => {
    await page.goto("/frameworks");
    await page.getByRole("button", { name: /create custom/i }).click();
    await expect(page.getByText("Sign in to build your own framework")).toBeVisible();
  });

  test("build a framework, preview it, save it, and it screens assets", async ({ page }) => {
    const name = `No tobacco ${RUN_ID}`;
    // The asset-page tab's accessible name is the framework name + its verdict.
    const tab = (verdict: string) =>
      page.getByRole("button", { name: new RegExp(`^${name}\\s*${verdict}$`) });

    await registerNewUser(page);

    await page.goto("/frameworks");
    await page.getByRole("button", { name: /create custom/i }).click();
    await page.getByLabel("Name").fill(name);

    // A company list makes the verdict independent of live fundamentals.
    await page.getByLabel("Industry screen").uncheck();
    await page.getByLabel("Debt ratio").uncheck();
    await page.getByLabel("Excluded companies").check();
    await page.getByLabel("Tickers to exclude").fill("mo, pm");

    await page.getByLabel("Preview ticker").fill("MO");
    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByTestId("preview-verdict")).toHaveText("Non-Compliant");

    await page.getByRole("button", { name: "Save framework" }).click();
    await expect(page.getByText("Framework saved", { exact: true })).toBeVisible();
    // Saved frameworks are switched on, so they screen assets right away.
    await expect(page.getByRole("switch", { name: `Disable ${name}` })).toBeVisible();

    await page.goto("/assets/MO");
    await expect(tab("Non-Compliant")).toBeVisible();

    await page.goto("/assets/MSFT");
    await expect(tab("Compliant")).toBeVisible();
  });
});
