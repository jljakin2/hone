import { existsSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

// Test helpers reach Supabase directly, so they need the same variables as the
// app: those of the throwaway Supabase that `supabase start` runs, which CI
// sets from `supabase status`. Variables already set win over .env.local.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// A port of its own, so the tests never run against a dev server left open on 3000.
const port = 3100;
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  // Helpers beside the specs have unit tests of their own, run by Vitest.
  testMatch: "**/*.spec.ts",
  // Counts the run's sign-ins and fails it if they near Supabase's rate limit.
  globalSetup: "./e2e/support/global-setup.ts",
  fullyParallel: true,
  // Each worker signs in once, so the sign-in count must not grow with the
  // machine's cores. Two, because the same machine also runs the whole Supabase.
  workers: 2,
  forbidOnly: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Tests run against the production build, the thing that ships.
    command: `pnpm build && pnpm start --port ${port}`,
    url: baseURL,
    // Never reuse a server: a stale build would make a failing change look green.
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
