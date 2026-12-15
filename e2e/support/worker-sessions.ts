import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

// Set by the global setup to a folder made for this run. Each worker saves its
// session there under its parallel index.
export const workerSessionsVariable = "HONE_E2E_WORKER_SESSIONS";

/**
 * The session saved for this worker index in this run, or a new one made and
 * saved. After a failed test Playwright starts a new worker with the same
 * index, and it reuses the session instead of signing in again.
 */
export async function savedForWorker<T>(index: number, signIn: () => Promise<T>): Promise<T> {
  const dir = process.env[workerSessionsVariable];
  if (!dir) {
    throw new Error(`${workerSessionsVariable} is not set: run browser tests with pnpm test:e2e.`);
  }
  const file = path.join(dir, `${index}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as T;
  const session = await signIn();
  // Written whole or not at all, so a worker killed mid-write leaves nothing half read.
  writeFileSync(`${file}.tmp`, JSON.stringify(session));
  renameSync(`${file}.tmp`, file);
  return session;
}

export function savedSessions<T>(dir: string): T[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(path.join(dir, name), "utf8")) as T);
}
