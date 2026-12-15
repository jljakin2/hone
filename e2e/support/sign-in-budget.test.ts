// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  checkSignInBudget,
  countSignIns,
  recordSignIn,
  signInBudget,
  signInLogVariable,
} from "./sign-in-budget";

describe("the sign-in budget", () => {
  let dir: string | undefined;

  afterEach(() => {
    delete process.env[signInLogVariable];
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("keeps clear of the 30 sign-ins Supabase allows in a burst", () => {
    expect(signInBudget).toBeLessThanOrEqual(20);
  });

  it("counts every sign-in recorded during a run", () => {
    dir = mkdtempSync(path.join(tmpdir(), "hone-sign-ins-"));
    process.env[signInLogVariable] = dir;

    recordSignIn("password");
    recordSignIn("sign-in form");
    recordSignIn("sign-up form");

    expect(countSignIns(dir)).toBe(3);
  });

  it("refuses to record when the run has no log, so no sign-in goes uncounted", () => {
    expect(() => recordSignIn("password")).toThrow(signInLogVariable);
  });

  it("fails loudly when the log is missing rather than passing with none", () => {
    expect(() => countSignIns(path.join(tmpdir(), "hone-no-such-log"))).toThrow(/missing/);
  });

  it("a run within the budget passes", () => {
    expect(() => checkSignInBudget(signInBudget)).not.toThrow();
  });

  it("a run over the budget fails and says how many", () => {
    expect(() => checkSignInBudget(signInBudget + 1)).toThrow(
      `${signInBudget + 1} sign-ins in one run`,
    );
  });
});

describe("every browser test uses the counted test fixtures", () => {
  const e2e = path.join(__dirname, "..");
  const specs = readdirSync(e2e, { recursive: true, encoding: "utf8" }).filter((name) =>
    name.endsWith(".spec.ts"),
  );

  it("finds the specs", () => {
    expect(specs.length).toBeGreaterThan(0);
  });

  // A spec that takes `test` straight from Playwright could sign in through a
  // form without the counter seeing it. Types are fine.
  it.each(specs)("%s imports only types from @playwright/test", (name) => {
    const source = readFileSync(path.join(e2e, name), "utf8");
    const imports = source.match(/import\s+(type\s+)?[^;]*?from\s+["']@playwright\/test["']/g) ?? [];
    expect(imports.filter((line) => !/^import\s+type\s/.test(line))).toEqual([]);
  });
});
