import { defineConfig, devices } from "@playwright/test";

// Set E2E_BASE_URL to run the same suite against a deployed site, e.g.
//   E2E_BASE_URL=https://niyyatrade.vercel.app npm run e2e
// Without it, the suite starts (or reuses) `npm run dev` on :3000.
const remoteBaseURL = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: ".",
  // A sleeping free-tier backend can take up to a minute to answer its first
  // request, so remote runs get much more headroom than local ones.
  timeout: remoteBaseURL ? 150_000 : 60_000,
  expect: { timeout: remoteBaseURL ? 90_000 : 20_000 },
  retries: 1,
  use: {
    baseURL: remoteBaseURL ?? "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: remoteBaseURL
    ? undefined
    : {
        command: "npm run dev",
        port: 3000,
        reuseExistingServer: !process.env.CI,
        cwd: "../",
      },
});
