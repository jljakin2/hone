// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { savedForWorker, savedSessions, workerSessionsVariable } from "./worker-sessions";

describe("worker sessions", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "hone-worker-sessions-"));
    process.env[workerSessionsVariable] = dir;
  });

  afterEach(() => {
    delete process.env[workerSessionsVariable];
    rmSync(dir, { recursive: true, force: true });
  });

  it("a worker that restarts reuses the session saved before it, without signing in again", async () => {
    const signIn = vi.fn(async () => ({ token: "first" }));

    const first = await savedForWorker(0, signIn);
    // A restarted worker is a new process with the same index and nothing in memory.
    const restarted = await savedForWorker(0, async () => ({ token: "second" }));

    expect(signIn).toHaveBeenCalledOnce();
    expect(restarted).toEqual(first);
  });

  it("each worker index has a session of its own", async () => {
    await savedForWorker(0, async () => ({ token: "zero" }));
    expect(await savedForWorker(1, async () => ({ token: "one" }))).toEqual({ token: "one" });
  });

  it("saves nothing when the sign-in fails, so the next worker tries again", async () => {
    await expect(
      savedForWorker(0, async () => {
        throw new Error("refused");
      }),
    ).rejects.toThrow("refused");
    expect(await savedForWorker(0, async () => ({ token: "again" }))).toEqual({ token: "again" });
  });

  it("lists every saved session, so the run can delete their accounts at the end", async () => {
    await savedForWorker(0, async () => ({ token: "zero" }));
    await savedForWorker(3, async () => ({ token: "three" }));
    expect(savedSessions(dir)).toEqual(expect.arrayContaining([{ token: "zero" }, { token: "three" }]));
    expect(savedSessions(dir)).toHaveLength(2);
  });

  it("refuses to run without the run's folder, so no session outlives its run", async () => {
    delete process.env[workerSessionsVariable];
    await expect(savedForWorker(0, async () => ({}))).rejects.toThrow(workerSessionsVariable);
  });
});
