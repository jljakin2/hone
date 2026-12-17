import { existsSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

// Test helpers reach Supabase directly, so they need the same variables as the
// app: those of the throwaway Supabase that `supabase start` runs, which CI
// sets from `supabase status`. Variables already set win over .env.local.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// The speed budgets run in CI, where every run is timed on the same kind of
// machine. On a machine of your own they run only when asked for by name.
// Workers read this config again without the command line, so the answer is
// passed to them in the environment they inherit.
const args = process.argv.slice(2);
if (args.some((arg, i) => arg === "--project=speed" || (arg === "--project" && args[i + 1] === "speed"))) {
  process.env.HONE_SPEED_ASKED = "1";
}
const runSpeed = Boolean(process.env.CI) || process.env.HONE_SPEED_ASKED === "1";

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
  projects: [
    { name: "chromium", testIgnore: "**/speed.spec.ts", use: { ...devices["Desktop Chrome"] } },
    // Timings mean nothing while other tests load the server, so the speed
    // budgets are measured alone, after every other test, one at a time.
    ...(runSpeed
      ? [
          {
            name: "speed",
            testMatch: "**/speed.spec.ts",
            dependencies: ["chromium"],
            workers: 1,
            // Before a test can set its own time, its setup empties the workspace,
            // seeds it through Supabase and loads the first page, which took over
            // 30 s with other test runs loading the machine and Supabase.
            timeout: 120_000,
            use: { ...devices["Desktop Chrome"] },
          },
        ]
      : []),
  ],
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
