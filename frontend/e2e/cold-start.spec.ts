import { test, expect } from "@playwright/test";

// The API sleeps on free hosting. Simulate a slow wake-up by holding every
// API response for a few seconds, longer than the banner's 3 s threshold.
test("shows a wake-up banner while the API is slow and hides it once it answers", async ({ page }) => {
  await page.route("**/api/v1/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 4500));
    await route.continue();
  });

  await page.goto("/");

  const banner = page.getByRole("status").filter({ hasText: "Waking the server" });
  await expect(banner).toBeVisible({ timeout: 10_000 });
  await expect(banner).toBeHidden({ timeout: 20_000 });
});

test("no wake-up banner once the API is awake", async ({ page }) => {
  // A deployed API may be asleep: let the landing page's ping wake it first.
  const awake = page.waitForResponse(
    (r) => r.url().includes("/api/v1/health/live") && r.ok(),
    { timeout: 90_000 },
  );
  await page.goto("/");
  await awake;

  await page.reload();
  await page.waitForTimeout(4000);
  await expect(page.getByText("Waking the server")).toHaveCount(0);
});
