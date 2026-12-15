import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { deleteAccount, type WorkerAccount } from "./accounts";
import { checkSignInBudget, countSignIns, signInLogVariable } from "./sign-in-budget";
import { savedSessions, workerSessionsVariable } from "./worker-sessions";

// Workers inherit the variables, so every sign-in and every worker's saved
// session in the run land in one folder. The returned function runs after every
// test: it deletes the workers' accounts, then fails the run if it signed in
// more often than the budget allows.
export default function globalSetup() {
  const run = mkdtempSync(path.join(tmpdir(), "hone-e2e-run-"));
  const signIns = path.join(run, "sign-ins");
  const workers = path.join(run, "workers");
  mkdirSync(signIns);
  mkdirSync(workers);
  process.env[signInLogVariable] = signIns;
  process.env[workerSessionsVariable] = workers;

  return async () => {
    try {
      const deleted = await Promise.allSettled(
        savedSessions<WorkerAccount>(workers).map(({ account }) => deleteAccount(account.id)),
      );
      const failed = deleted.filter((result) => result.status === "rejected");
      if (failed.length) {
        throw new AggregateError(failed.map((result) => result.reason), "Worker accounts were left behind.");
      }
    } finally {
      const count = countSignIns(signIns);
      rmSync(run, { recursive: true, force: true });
      console.log(`Sign-ins this run: ${count}`);
      checkSignInBudget(count);
    }
  };
}
