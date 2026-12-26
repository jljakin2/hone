// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// The browser suite was cut to what only a browser or a real database can
// show (issue #120). These keep it from creeping back, and keep the app from
// reaching past row-level security, which the privacy tests rely on.

const root = path.join(__dirname, "..", "..");
const e2e = path.join(root, "e2e");

function filesUnder(folder: string, pattern: RegExp): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => pattern.test(name))
    .sort();
}

const specs = filesUnder(e2e, /\.spec\.ts$/);
const source = (name: string) => readFileSync(path.join(e2e, name), "utf8");

// One entry per test, as `playwright test --list` counts them: 18 that drive
// the app and 19 database-only ones. A new test means changing this on purpose.
const testsPerSpec: Record<string, number> = {
  "auth.spec.ts": 1,
  "export.spec.ts": 3,
  "import.spec.ts": 1,
  "inbox.spec.ts": 3,
  "notes.spec.ts": 1,
  "offline.spec.ts": 1,
  "pieces.spec.ts": 2,
  "readability.spec.ts": 1,
  "rls.spec.ts": 19,
  "shared-browser.spec.ts": 2,
  "write.spec.ts": 3,
};

describe("the browser suite", () => {
  it("is the 37 tests it was cut to, and added to on purpose, in these files", () => {
    const counts = Object.fromEntries(
      specs.map((name) => [name, source(name).match(/^\s*(test|signedInTest)\(/gm)?.length ?? 0]),
    );
    expect(counts).toEqual(testsPerSpec);
    expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(37);
  });

  // A test makes no account of its own: browser tests share the worker's. Only
  // these files do: two need a second person, and the offline test signs its
  // writer out, which would end the worker account's session for the tests after it.
  it.each(specs.filter((name) => !["rls.spec.ts", "shared-browser.spec.ts", "offline.spec.ts"].includes(name)))(
    "%s makes no account of its own",
    (name) => {
      expect(source(name)).not.toMatch(/\bcreateAccount\(/);
    },
  );
});

describe("the app", () => {
  const files = filesUnder(path.join(root, "src"), /\.(ts|tsx)$/);

  it("finds the app's files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  // The app reads and writes only as the signed-in writer, so row-level
  // security decides what anyone sees. The secret key would skip it.
  it.each(files)("src/%s never uses the secret key or an admin client", (name) => {
    const text = readFileSync(path.join(root, "src", name), "utf8");
    expect(text).not.toMatch(/SUPABASE_SECRET_KEY|SERVICE_ROLE|service_role|sb_secret_|auth\.admin|adminClient/);
  });
});
