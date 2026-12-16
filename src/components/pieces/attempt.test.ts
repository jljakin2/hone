import { redirect } from "next/navigation";
import { afterEach, describe, expect, it, vi } from "vitest";

import { attempt, holdLeaving, persist, saveInOrder } from "./attempt";

function leave() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("attempt", () => {
  it("passes on what the action returns, and reads a failed request as an error", async () => {
    expect(await attempt(async () => ({ error: undefined, idea: 1 }))).toEqual({
      error: undefined,
      idea: 1,
    });
    expect(await attempt(async () => Promise.reject(new TypeError("Failed to fetch")))).toEqual({
      error: "That didn't save. Try again.",
    });
  });

  it("warns before the page is left while anything is still saving", async () => {
    expect(leave()).toBe(false);

    let finishFirst = () => {};
    let finishSecond = () => {};
    const first = attempt(() => new Promise<{ error?: string }>((done) => (finishFirst = () => done({}))));
    const second = attempt(() => new Promise<{ error?: string }>((done) => (finishSecond = () => done({}))));
    expect(leave()).toBe(true);

    finishFirst();
    await first;
    expect(leave()).toBe(true);

    finishSecond();
    await second;
    expect(leave()).toBe(false);
  });
});

describe("holdLeaving", () => {
  it("asks first until released, once, however often it is called", () => {
    const release = holdLeaving();
    expect(leave()).toBe(true);
    release();
    release();
    expect(leave()).toBe(false);
  });
});

const isRedirect = (error: unknown) => String((error as { digest?: string }).digest).startsWith("NEXT_REDIRECT");

describe("persist", () => {
  afterEach(() => vi.useRealTimers());

  it("sends a request that failed on the way again on its own, after 2 s doubling to 30 s, and says so until it lands", async () => {
    vi.useFakeTimers();
    const answers: Promise<{ error?: string; id?: string }>[] = [
      ...Array.from({ length: 7 }, () => Promise.reject(new TypeError("Failed to fetch"))),
      Promise.resolve({ id: "i1" }),
    ];
    answers.forEach((answer) => answer.catch(() => {}));
    const action = vi.fn(() => answers.shift()!);
    const retrying = vi.fn();
    const done = persist(action, retrying);

    const waits: number[] = [];
    for (let call = 1; call < 8; call++) {
      while (vi.getTimerCount() === 0) await vi.advanceTimersByTimeAsync(0);
      expect(action).toHaveBeenCalledTimes(call);
      expect(leave()).toBe(true);
      const before = Date.now();
      await vi.runOnlyPendingTimersAsync();
      waits.push(Date.now() - before);
    }
    expect(await done).toEqual({ id: "i1" });
    expect(waits).toEqual([2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000]);
    expect(retrying.mock.calls.map(([on]) => on)).toEqual([true, true, true, true, true, true, true, false]);
    expect(leave()).toBe(false);
  });

  it("takes the server's answer, an error included, as final", async () => {
    for (const error of ["Keep an idea under 500 characters.", "That didn't save. Try again."]) {
      const action = vi.fn(async () => ({ error }));
      expect(await persist(action)).toEqual({ error });
      expect(action).toHaveBeenCalledTimes(1);
    }
    expect(leave()).toBe(false);
  });

  it("leaves a redirect the server answered with to Next.js", async () => {
    const action = vi.fn(async (): Promise<{ error?: string }> => redirect("/pieces/p1"));
    await expect(persist(action)).rejects.toSatisfy(isRedirect);
    expect(action).toHaveBeenCalledTimes(1);
    expect(leave()).toBe(false);
  });

  it("takes a throw from the server, such as an action a new build no longer has, as final", async () => {
    const action = vi.fn(async () => Promise.reject(new Error("Failed to find Server Action")));
    const retrying = vi.fn();
    expect(await persist(action, retrying)).toEqual({ error: "That didn't save. Try again." });
    expect(action).toHaveBeenCalledTimes(1);
    expect(retrying).toHaveBeenCalledWith(false);
    expect(leave()).toBe(false);
  });
});

describe("saveInOrder", () => {
  afterEach(() => vi.useRealTimers());

  it("sends each save after the one before has landed, even one being sent again", async () => {
    vi.useFakeTimers();
    const sent: string[] = [];
    const retrying = vi.fn();
    const send = saveInOrder(retrying);
    const first = vi
      .fn()
      .mockImplementationOnce(async () => {
        sent.push("first");
        throw new TypeError("Failed to fetch");
      })
      .mockImplementationOnce(async () => {
        sent.push("first again");
        return {};
      });
    const done = [send(first), send(async () => (sent.push("second"), { error: "Refused." })), send(async () => (sent.push("third"), {}))];
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toEqual(["first"]);
    expect(retrying).toHaveBeenLastCalledWith(true);

    await vi.advanceTimersByTimeAsync(2000);
    expect(await Promise.all(done)).toEqual([{}, { error: "Refused." }, {}]);
    expect(sent).toEqual(["first", "first again", "second", "third"]);
    expect(retrying).toHaveBeenLastCalledWith(false);
  });

  it("says it is retrying until every queued save has landed, not when the first one does", async () => {
    vi.useFakeTimers();
    const retrying = vi.fn();
    const send = saveInOrder(retrying);
    const offlineOnce = () =>
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce({});
    const done = [send(offlineOnce()), send(offlineOnce())];
    await vi.advanceTimersByTimeAsync(0);
    expect(retrying).toHaveBeenLastCalledWith(true);

    // The first lands and the second fails on its way: still not saved.
    await vi.advanceTimersByTimeAsync(2000);
    expect(retrying).not.toHaveBeenCalledWith(false);

    await vi.advanceTimersByTimeAsync(2000);
    await Promise.all(done);
    expect(retrying).toHaveBeenLastCalledWith(false);
  });
});
