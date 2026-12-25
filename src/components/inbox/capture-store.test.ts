import { beforeEach, describe, expect, it, vi } from "vitest";

const saveCapture = vi.fn();
vi.mock("@/lib/notes/capture-actions", () => ({
  saveCapture: (...args: unknown[]) => saveCapture(...args),
}));

const {
  clearKept,
  closeScope,
  forget,
  isRetrying,
  keep,
  keptCaptures,
  onRetrying,
  openScope,
  refusalOf,
  retryAfter,
  save,
  stop,
  whenSaved,
} = await import("./capture-store");

beforeEach(() => {
  localStorage.clear();
  openScope("u1:w1");
  saveCapture.mockReset();
  saveCapture.mockResolvedValue({});
});


/** What this page keeps under a key: each open page keeps under its own (lib/kept-store.ts). */
const keptAt = (key: string) => {
  const found = Object.keys(localStorage).find((one) => one === key || one.startsWith(`${key}~`));
  return found === undefined ? null : localStorage.getItem(found);
};

describe("words kept in the browser", () => {
  it("keeps, lists and forgets a capture's words", () => {
    keep("a", "Half a thought", "2026-12-16T00:00:00Z");
    localStorage.setItem("other", "left alone");
    expect(keptCaptures()).toEqual([{ id: "a", body: "Half a thought", createdAt: "2026-12-16T00:00:00Z" }]);
    forget("a");
    expect(keptCaptures()).toEqual([]);
    expect(localStorage.getItem("other")).toBe("left alone");
  });

  it("skips what it cannot read, and what is not a capture", () => {
    localStorage.setItem("hone:capture:u1:w1:broken", "{not json");
    localStorage.setItem("hone:capture:u1:w1:odd", JSON.stringify({ body: 3 }));
    expect(keptCaptures()).toEqual([]);
  });

  it("carries on when the browser refuses to keep anything", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() => keep("a", "words", "t")).not.toThrow();
    setItem.mockRestore();

    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("refused");
    });
    expect(keptCaptures()).toEqual([]);
    vi.restoreAllMocks();
  });
});

describe("whose words they are", () => {
  it("keeps words under the writer and workspace signed in, and lists only theirs", () => {
    keep("a", "Mine", "t");
    openScope("u2:w2");
    keep("b", "Theirs", "t");
    expect(keptCaptures().map(({ id }) => id)).toEqual(["b"]);
    openScope("u1:w1");
    expect(keptCaptures().map(({ id }) => id)).toEqual(["a"]);
    forget("a");
    openScope("u2:w2");
    expect(keptCaptures().map(({ id }) => id)).toEqual(["b"]);
  });

  it("keeps, lists and saves nothing once signed out", async () => {
    clearKept();
    keep("a", "words", "t");
    expect(localStorage.length).toBe(0);
    expect(keptCaptures()).toEqual([]);
    await save("a", "words", "t");
    expect(saveCapture).not.toHaveBeenCalled();
  });

  it("holds a save, and says so, while the page has no one signed in for a moment, then sends it", async () => {
    vi.useFakeTimers();
    closeScope("u1:w1");
    keep("a", "words", "t");
    await save("a", "words", "t");
    expect(saveCapture).not.toHaveBeenCalled();
    expect(isRetrying("a")).toBe(true);

    openScope("u1:w1");
    expect(keptCaptures().map(({ id }) => id)).toEqual(["a"]);
    await vi.advanceTimersByTimeAsync(retryAfter.first);
    expect(saveCapture).toHaveBeenCalledWith("u1", "a", "words", "t");
    expect(isRetrying("a")).toBe(false);
    vi.useRealTimers();
  });

  it("drops a held save when someone else signs in", async () => {
    vi.useFakeTimers();
    closeScope("u1:w1");
    await save("a", "words", "t");
    openScope("u2:w2");
    await vi.advanceTimersByTimeAsync(retryAfter.most);
    expect(saveCapture).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("keeps every writer's words on this device and stops every retry on signing out", async () => {
    vi.useFakeTimers();
    saveCapture.mockResolvedValue({ error: "That didn't save." });
    keep("a", "words", "t");
    await save("a", "words", "t");
    openScope("u2:w2");
    keep("b", "more", "t");
    localStorage.setItem("other", "left alone");

    clearKept();
    expect(keptAt("hone:capture:u1:w1:a")).not.toBeNull();
    expect(keptAt("hone:capture:u2:w2:b")).not.toBeNull();
    expect(keptCaptures()).toEqual([]);
    expect(isRetrying("a")).toBe(false);
    await vi.advanceTimersByTimeAsync(retryAfter.most);
    expect(saveCapture).toHaveBeenCalledTimes(1);

    // A save the page asks for after signing out, as a card leaves, goes nowhere.
    await save("a", "words", "t");
    expect(saveCapture).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("drops a save asked for by one writer once another is signed in", async () => {
    let release!: () => void;
    saveCapture.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve({}))));
    const first = save("a", "one", "t");
    await vi.waitFor(() => expect(saveCapture).toHaveBeenCalledTimes(1));
    const second = save("a", "two", "t");
    openScope("u2:w2");
    release();
    await Promise.all([first, second]);
    expect(saveCapture).toHaveBeenCalledTimes(1);
  });
});

describe("save", () => {
  it("saves one after another, skips a save a newer one overtook, and forgets the kept words once saved", async () => {
    let release!: () => void;
    saveCapture.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve({}))));
    keep("a", "three", "t");

    const first = save("a", "one", "t");
    await vi.waitFor(() => expect(saveCapture).toHaveBeenCalledTimes(1));
    const second = save("a", "two", "t");
    const third = save("a", "three", "t");
    release();
    await Promise.all([first, second, third, whenSaved("a")]);

    expect(saveCapture.mock.calls).toEqual([
      ["u1", "a", "one", "t"],
      // The second carries the mark of the copy the server took from the first.
      ["u1", "a", "three", "t", expect.any(Array)],
    ]);
    expect(keptCaptures()).toEqual([]);
  });

  it("keeps the words when a save fails, and tries again on its own, later each time", async () => {
    vi.useFakeTimers();
    const changed = vi.fn();
    const unsubscribe = onRetrying(changed);
    keep("b", "words", "t");
    saveCapture.mockResolvedValueOnce({ error: "That didn't save." }).mockRejectedValueOnce(new Error("offline"));

    expect(await save("b", "words", "t")).toEqual({ error: "That didn't save." });
    expect(isRetrying("b")).toBe(true);
    expect(keptCaptures()).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(retryAfter.first);
    expect(saveCapture).toHaveBeenCalledTimes(2);
    expect(isRetrying("b")).toBe(true);

    await vi.advanceTimersByTimeAsync(retryAfter.first * 2);
    expect(saveCapture).toHaveBeenCalledTimes(3);
    expect(isRetrying("b")).toBe(false);
    expect(keptCaptures()).toEqual([]);
    unsubscribe();
    vi.useRealTimers();
  });

  it("stops at a refusal that trying again cannot change, says why, and keeps the words", async () => {
    vi.useFakeTimers();
    const changed = vi.fn();
    const unsubscribe = onRetrying(changed);
    saveCapture.mockResolvedValueOnce({ error: "Too long to keep as one note. Split it.", refused: true });
    keep("d", "too much", "t");
    await save("d", "too much", "t");
    expect(isRetrying("d")).toBe(false);
    expect(refusalOf("d")).toBe("Too long to keep as one note. Split it.");
    expect(keptCaptures()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(retryAfter.most);
    expect(saveCapture).toHaveBeenCalledTimes(1);

    // Cut down, it saves, and the refusal goes.
    await save("d", "less", "t");
    expect(refusalOf("d")).toBeUndefined();
    expect(keptCaptures()).toEqual([]);
    unsubscribe();
    vi.useRealTimers();
  });

  it("stops trying a capture that is gone", async () => {
    vi.useFakeTimers();
    saveCapture.mockResolvedValueOnce({ error: "That didn't save." });
    keep("c", "words", "t");
    await save("c", "words", "t");
    stop("c");
    expect(isRetrying("c")).toBe(false);
    expect(keptCaptures()).toEqual([]);
    await vi.advanceTimersByTimeAsync(retryAfter.most);
    expect(saveCapture).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("has nothing to wait for on a capture never saved", async () => {
    await expect(whenSaved("never")).resolves.toBeUndefined();
  });
});
