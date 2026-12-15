import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { checkSignInBudget, countSignIns, signInLogVariable } from "./sign-in-budget";

// Workers inherit the variable, so every sign-in in the run lands in one folder.
// The returned function runs after every test, and fails the run if it signed
// in more often than the budget allows.
export default function globalSetup() {
  const dir = mkdtempSync(path.join(tmpdir(), "hone-e2e-sign-ins-"));
  process.env[signInLogVariable] = dir;

  return () => {
    const count = countSignIns(dir);
    rmSync(dir, { recursive: true, force: true });
    console.log(`Sign-ins this run: ${count}`);
    checkSignInBudget(count);
  };
}
