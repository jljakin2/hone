import { describe, expect, it } from "vitest";

import { attempt, holdLeaving } from "./attempt";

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
    expect(await attempt(async () => Promise.reject(new Error("offline")))).toEqual({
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
