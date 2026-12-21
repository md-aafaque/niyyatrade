import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";

// Unique per run, so the suite can also run against a deployed environment.
const RUN_ID = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
// Generated per run: no credential lives in the repo, and accounts this suite
// creates on a deployed site can't be signed into by anyone else.
const PASSWORD = randomUUID();
const VERDICT = /^(Compliant|Non-Compliant|Insufficient data)$/;

async function registerNewUser(page: Page) {
  await page.goto("/register");
  await page.getByLabel("Name").fill("E2E Trader");
  await page.getByLabel("Email").fill(`e2e+${RUN_ID}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm Password").fill(PASSWORD);
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/portfolio/);
}

test.describe("Critical path: search → compliance → sign in → order", () => {
  test("guest looks up a ticker and sees its compliance verdict", async ({ page }) => {
    await page.goto("/");

    await page.getByPlaceholder(/look up any ticker/i).fill("AAPL");
    await page.getByRole("button", { name: /look up/i }).click();

    await expect(page).toHaveURL(/\/assets\/AAPL/i);
    await expect(page.getByText("Key Statistics").first()).toBeVisible();
    await expect(page.getByText(VERDICT).first()).toBeVisible();
  });

  test("guest buy prompts sign-in", async ({ page }) => {
    await page.goto("/assets/AAPL");

    await page.getByLabel("Quantity").fill("1");
    await page.getByRole("button", { name: /buy aapl/i }).click();

    await expect(page.getByRole("heading", { name: "Sign in to trade" })).toBeVisible();
  });

  test("login rejects wrong credentials", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("Welcome back")).toBeVisible();

    await page.getByLabel("Email").fill(`nobody+${RUN_ID}@example.com`);
    await page.getByLabel("Password").fill(`${PASSWORD}-wrong`);
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page.locator("#login-error")).toContainText(/invalid email or password/i);
  });

  test("register validates confirm password", async ({ page }) => {
    await page.goto("/register");

    await page.getByLabel("Name").fill("Test User");
    await page.getByLabel("Email").fill(`mismatch+${RUN_ID}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByLabel("Confirm Password").fill(`${PASSWORD}-different`);
    await page.getByRole("button", { name: /create account/i }).click();

    await expect(page.getByText("Passwords do not match")).toBeVisible();
  });

  test("portfolio redirects guests to login", async ({ page }) => {
    await page.goto("/portfolio");
    await expect(page).toHaveURL(/\/login/);
  });

  // A limit order is accepted at any hour, so this runs whether or not the
  // US market is open. A $1 limit never fills, and the order is cancelled.
  test("new user registers, places a limit order and cancels it", async ({ page }) => {
    await registerNewUser(page);

    await page.goto("/assets/AAPL");
    await expect(page.getByText(VERDICT).first()).toBeVisible();

    await page.getByRole("button", { name: "Limit", exact: true }).click();
    await page.getByLabel(/limit price/i).fill("1.00");
    await page.getByLabel("Quantity").fill("1");
    await page.getByRole("button", { name: /buy aapl/i }).click();

    // A non-compliant verdict under the active framework asks for confirmation.
    const placed = page.getByText("Limit order placed", { exact: true });
    const confirm = page.getByRole("button", { name: /confirm & buy/i });
    await expect(placed.or(confirm).first()).toBeVisible();
    if (await confirm.isVisible()) await confirm.click();
    await expect(placed).toBeVisible();

    await page.goto("/history");
    const pending = page.getByRole("row").filter({ hasText: "AAPL" }).filter({ hasText: "Pending" });
    await expect(pending).toHaveCount(1);
    await pending.getByRole("button", { name: /cancel/i }).click();
    await expect(
      page.getByRole("row").filter({ hasText: "AAPL" }).filter({ hasText: "Cancelled" }),
    ).toHaveCount(1);
  });
});
