import { describe, expect, it } from "vitest";

const { clearImages, heldImages, holdImage, releaseImage } = await import("./image-store");

describe("images held in this browser", () => {
  it("keeps nothing, and carries on, where the browser has no store for them", async () => {
    expect(typeof indexedDB).toBe("undefined");
    const image = { key: "k1", scope: "u1:w1", noteId: "n1", createdAt: "t", file: new Blob() };
    await expect(holdImage(image)).resolves.toBeUndefined();
    await expect(heldImages("u1:w1")).resolves.toEqual([]);
    await expect(releaseImage("k1")).resolves.toBeUndefined();
    await expect(clearImages()).resolves.toBeUndefined();
  });
});
