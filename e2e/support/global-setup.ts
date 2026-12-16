import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { adminClient, deleteAccount, type WorkerAccount } from "./accounts";
import { removeImageFiles, removeOrphanImageFiles } from "./images";
import { checkSignInBudget, countSignIns, signInLogVariable } from "./sign-in-budget";
import { savedSessions, workerSessionsVariable } from "./worker-sessions";

// Workers inherit the variables, so every sign-in and every worker's saved
// session in the run land in one folder. The returned function runs after every
// test: it deletes the workers' accounts and their image files, then fails the
// run if any test left image files behind or it signed in more often than the
// budget allows.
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
      const accounts = savedSessions<WorkerAccount>(workers).map(({ account }) => account.id);
      if (accounts.length) {
        const { data, error } = await adminClient().from("workspaces").select("id").in("created_by", accounts);
        if (error) throw error;
        await removeImageFiles(data.map((row) => row.id));
      }
      const deleted = await Promise.allSettled(accounts.map((id) => deleteAccount(id)));
      const failed = deleted.filter((result) => result.status === "rejected");
      if (failed.length) {
        throw new AggregateError(failed.map((result) => result.reason), "Worker accounts were left behind.");
      }
      const leftBehind = await removeOrphanImageFiles();
      if (leftBehind.length) {
        throw new Error(`Tests left ${leftBehind.length} image files in Storage. They are removed now: ${leftBehind.join(", ")}`);
      }
    } finally {
      const count = countSignIns(signIns);
      rmSync(run, { recursive: true, force: true });
      console.log(`Sign-ins this run: ${count}`);
      checkSignInBudget(count);
    }
  };
}
