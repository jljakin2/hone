import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const recordImage = vi.fn();
const removeCapture = vi.fn();
vi.mock("@/lib/notes/capture-actions", () => ({
  recordImage: (...args: unknown[]) => recordImage(...args),
  removeCapture: (...args: unknown[]) => removeCapture(...args),
}));

const upload = vi.fn();
const remove = vi.fn();
const from = vi.fn(() => ({ upload, remove }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ storage: { from } }) }));

const { callOffSending, prepareImage, startSending, uploadImage } = await import("./upload");

const close = vi.fn();
function bitmap(width: number, height: number) {
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width, height, close })));
}
function redrawsAs(type: string | null, size = 100) {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
    done(type ? new Blob([new Uint8Array(size)], { type }) : null),
  );
}

beforeEach(() => {
  close.mockReset();
  recordImage.mockReset();
  upload.mockReset();
  remove.mockReset();
  remove.mockResolvedValue({ error: null });
  removeCapture.mockReset();
  removeCapture.mockResolvedValue({});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("prepareImage", () => {
  it("sends a small image of a kind the bucket takes as it is", async () => {
    bitmap(640, 480);
    const file = new File([new Uint8Array(10)], "photo.png", { type: "image/png" });
    expect(await prepareImage(file)).toEqual({ blob: file, type: "image/png", width: 640, height: 480 });
    expect(close).toHaveBeenCalled();
  });

  it("brings a large photo down to a 2048px long edge", async () => {
    bitmap(4096, 3072);
    redrawsAs("image/webp");
    const prepared = await prepareImage(new File(["x"], "big.jpg", { type: "image/jpeg" }));
    expect(prepared).toMatchObject({ type: "image/webp", width: 2048, height: 1536 });
  });

  it("redraws a kind the bucket does not take, and refuses what it cannot read or keep", async () => {
    bitmap(100, 100);
    redrawsAs("image/png");
    expect(await prepareImage(new File(["x"], "a.heic", { type: "image/heic" }))).toMatchObject({ type: "image/png" });

    redrawsAs(null);
    expect(await prepareImage(new File(["x"], "a.heic", { type: "image/heic" }))).toEqual({
      error: "Hone can't read that image.",
    });

    redrawsAs("image/png", 11 * 1024 * 1024);
    expect(await prepareImage(new File(["x"], "a.heic", { type: "image/heic" }))).toEqual({
      error: "That image is over 10 MB, even made smaller.",
    });

    vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new Error("bad"))));
    expect(await prepareImage(new File(["x"], "a.png", { type: "image/png" }))).toEqual({
      error: "Hone can't read that image.",
    });
    expect(await prepareImage(new File(["x"], "a.txt", { type: "text/plain" }))).toEqual({
      error: "Only images can go in a capture.",
    });
  });
});

describe("uploadImage", () => {
  const prepared = { blob: new Blob([new Uint8Array(5)], { type: "image/png" }), type: "image/png" as const, width: 2, height: 3 };

  it("puts the file in the note's folder under the name it was given, then records it", async () => {
    upload.mockResolvedValue({ error: null });
    recordImage.mockResolvedValue({ image: { id: "i1" } });
    expect(await uploadImage("u1", "w1", "n1", "f1", prepared)).toEqual({ image: { id: "i1" } });
    expect(from).toHaveBeenCalledWith("note-images");
    const [path, , options] = upload.mock.calls[0];
    expect(path).toBe("w1/n1/f1.png");
    expect(options).toEqual({ contentType: "image/png", upsert: false });
    expect(recordImage).toHaveBeenCalledWith("u1", "n1", { path, type: "image/png", bytes: 5, width: 2, height: 3 });
  });

  it("records a file already sent before a reload cut the page off", async () => {
    upload.mockResolvedValue({ error: Object.assign(new Error("The resource already exists"), { statusCode: "409" }) });
    recordImage.mockResolvedValue({ image: { id: "i1" } });
    expect(await uploadImage("u1", "w1", "n1", "f1", prepared)).toEqual({ image: { id: "i1" } });
    expect(remove).not.toHaveBeenCalled();
  });

  it("sends the file again after a failure on the way, a few times, before giving up", async () => {
    vi.useFakeTimers();
    const lost = new Error("fetch failed");
    upload.mockResolvedValueOnce({ error: lost }).mockResolvedValueOnce({ error: Object.assign(new Error("busy"), { statusCode: "503" }) });
    upload.mockResolvedValueOnce({ error: null });
    recordImage.mockResolvedValue({ image: { id: "i1" } });
    const sent = uploadImage("u1", "w1", "n1", "f1", prepared);
    await vi.runAllTimersAsync();
    expect(await sent).toEqual({ image: { id: "i1" } });
    expect(upload).toHaveBeenCalledTimes(3);

    upload.mockReset();
    upload.mockResolvedValue({ error: lost });
    const failed = uploadImage("u1", "w1", "n1", "f1", prepared);
    await vi.runAllTimersAsync();
    expect(await failed).toEqual({ error: "That image didn't save. Try again." });
    expect(upload).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it("says so when the file does not save", async () => {
    upload.mockResolvedValue({ error: Object.assign(new Error("refused"), { statusCode: "403" }) });
    expect(await uploadImage("u1", "w1", "n1", "f1", prepared)).toEqual({ error: "That image didn't save. Try again." });
    expect(recordImage).not.toHaveBeenCalled();
  });

  it("takes the file back out when it cannot be recorded, so none is left without its note", async () => {
    upload.mockResolvedValue({ error: null });
    recordImage.mockResolvedValueOnce({ error: "That didn't save. Try again." }).mockRejectedValueOnce(new Error("offline"));
    expect(await uploadImage("u1", "w1", "n1", "f1", prepared)).toEqual({ error: "That didn't save. Try again." });
    expect(remove).toHaveBeenCalledWith(["w1/n1/f1.png"]);
    expect(await uploadImage("u1", "w1", "n1", "f1", prepared)).toEqual({ error: "That image didn't save. Try again." });
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("leaves the file alone when the record is refused because someone else is signed in", async () => {
    upload.mockResolvedValue({ error: null });
    recordImage.mockResolvedValue({ error: "Someone else is signed in now, so this was not kept.", refused: true });
    expect(await uploadImage("u1", "w1", "n1", "f1", prepared)).toMatchObject({ refused: true });
    expect(remove).not.toHaveBeenCalled();
  });

  it("calls off on signing out what is still on its way, taking back its file and empty capture, within a second", async () => {
    upload.mockReturnValue(new Promise(() => {}));
    const signal = startSending("f1", "n1");
    const sent = uploadImage("u1", "w1", "n1", "f1", prepared, signal);
    await vi.waitFor(() => expect(upload).toHaveBeenCalled());

    await callOffSending();
    expect(signal.aborted).toBe(true);
    expect(await sent).toEqual({ cancelled: true });
    expect(remove).toHaveBeenCalledWith(["w1/n1/f1.png"]);
    expect(removeCapture).toHaveBeenCalledWith("n1");
    expect(recordImage).not.toHaveBeenCalled();

    // However slow the clean-up, signing out waits no more than a second for it.
    vi.useFakeTimers();
    removeCapture.mockReturnValue(new Promise(() => {}));
    startSending("f2", "n2");
    const leaving = callOffSending();
    await vi.advanceTimersByTimeAsync(1000);
    await expect(leaving).resolves.toBeUndefined();
    vi.useRealTimers();
  });
});
