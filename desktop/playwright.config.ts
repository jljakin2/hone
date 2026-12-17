import { existsSync } from "node:fs";
import path from "node:path";

import { defineConfig } from "@playwright/test";

import { localSupabaseUrl } from "./e2e/local-only";

// The desktop shell's one test, kept apart from e2e/ and its pinned suite.
// Like e2e/, it reads the throwaway Supabase's variables, which win over .env.local,
// and it refuses to start if they point anywhere but this machine.
const root = path.join(__dirname, "..");
const envFile = path.join(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);
localSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);

// A port of its own, so it never meets the browser tests' server on 3100.
const port = 3101;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  forbidOnly: true,
  // No retries: the test signs in through the form once, and a retry would sign in again.
  retries: 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure" },
  webServer: {
    // The production build, as in e2e/.
    command: `pnpm build && pnpm start --hostname 127.0.0.1 --port ${port}`,
    cwd: root,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
