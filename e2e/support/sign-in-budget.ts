import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// Supabase Auth limits POST /auth/v1/token, where every password sign-in goes,
// by IP: a burst of 30, then 150 per 5 minutes. A run that signs in more than
// that has its last sign-ins rejected. 20 leaves room for a second run soon after.
export const signInBudget = 20;

// Set by the global setup to a folder made for this run. Each worker writes its
// own file, so parallel writes never lose a count.
export const signInLogVariable = "HONE_E2E_SIGN_IN_LOG";

export type SignInKind = "password" | "sign-in form" | "sign-up form";

export function recordSignIn(kind: SignInKind) {
  const dir = process.env[signInLogVariable];
  if (!dir) {
    throw new Error(`${signInLogVariable} is not set: run browser tests with pnpm test:e2e.`);
  }
  appendFileSync(path.join(dir, `${process.pid}.log`), `${kind}\n`);
}

export function countSignIns(dir: string): number {
  if (!existsSync(dir)) throw new Error(`The sign-in log ${dir} is missing.`);
  return readdirSync(dir)
    .map((name) => readFileSync(path.join(dir, name), "utf8"))
    .join("")
    .split("\n")
    .filter(Boolean).length;
}

export function checkSignInBudget(count: number) {
  if (count > signInBudget) {
    throw new Error(
      `${count} sign-ins in one run, over the budget of ${signInBudget}. ` +
        "Sign in once per worker and reuse the session; see docs/checks.md.",
    );
  }
}
