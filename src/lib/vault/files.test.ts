import { describe, expect, it, vi } from "vitest";

// No waiting between tries in a test.
vi.mock("@/lib/storage-errors", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/storage-errors")>()),
  retryWaits: [0, 0],
}));

import { fileKind, parseFileRows, sendFile, size, sniff, storagePathFor, type Bucket, type FileRow } from "./files";

const workspace = "00000000-0000-4000-8000-000000000001";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 1, 2, 3]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

function planned(path: string, bytes: Uint8Array | (() => Promise<Blob>)) {
  const blob = typeof bytes === "function" ? bytes : async () => new Blob([bytes as BlobPart]);
  return { path, size: typeof bytes === "function" ? 0 : bytes.length, blob };
}

function bucket(...answers: Array<{ error: Error | null }>) {
  const upload = vi.fn<Bucket["upload"]>();
  for (const answer of answers) upload.mockResolvedValueOnce(answer);
  return { upload };
}

const storageError = (statusCode: string) => Object.assign(new Error("storage"), { statusCode });

describe("fileKind", () => {
  it("keeps the five kinds Hone shows by extension, in any case, and names every kind it lists", () => {
    expect(fileKind("a/b.JPG")).toEqual({ type: "image/jpeg" });
    expect(fileKind("b.avif")).toEqual({ type: "image/avif" });
    expect(fileKind("c.heic")).toEqual({ reason: "HEIC image. Hone doesn’t show this kind of image yet." });
    expect(fileKind("d.webm")).toEqual({ reason: "Video. Videos don’t come in yet." });
    expect(fileKind("e.csv")).toBeNull();
    expect(fileKind("no-extension")).toBeNull();
  });
});

describe("size", () => {
  it("says a size as a person reads it", () => {
    expect([size(1), size(999), size(34_000), size(12_345_678), size(2_500_000_000)]).toEqual([
      "1 byte",
      "999 bytes",
      "34 KB",
      "12.3 MB",
      "2.5 GB",
    ]);
  });
});

describe("sniff", () => {
  it("reads what a file is from its first bytes", () => {
    expect(sniff(png)).toBe("image/png");
    expect(sniff(jpeg)).toBe("image/jpeg");
    expect(sniff(new Uint8Array(ascii("GIF89a....")))).toBe("image/gif");
    expect(sniff(new Uint8Array(ascii("RIFF\0\0\0\0WEBPVP8 ")))).toBe("image/webp");
    expect(sniff(new Uint8Array(ascii("\0\0\0\x1cftypavif")))).toBe("image/avif");
    expect(sniff(new Uint8Array(ascii("<svg xmlns=")))).toBeNull();
    expect(sniff(new Uint8Array())).toBeNull();
  });
});

describe("storagePathFor", () => {
  it("is fixed by the vault path, whatever its case, so a file sent again lands in the same place", async () => {
    const one = await storagePathFor(workspace, "img/Pic.png", "image/png");
    expect(one).toMatch(new RegExp(`^${workspace}/[0-9a-f]{64}\\.png$`));
    expect(await storagePathFor(workspace, "IMG/pic.PNG", "image/png")).toBe(one);
    expect(await storagePathFor(workspace, "img/other.png", "image/png")).not.toBe(one);
  });
});

describe("sendFile", () => {
  it("sends the file's own bytes, unchanged, with the kind its bytes say", async () => {
    const files = bucket({ error: null });
    const sent = await sendFile(files, workspace, planned("ideas/diagram.jpg", png));

    const [path, body, options] = files.upload.mock.calls[0];
    expect(path).toBe(await storagePathFor(workspace, "ideas/diagram.jpg", "image/png"));
    expect(new Uint8Array(await body.arrayBuffer())).toEqual(png);
    expect(body.type).toBe("image/png");
    expect(options).toEqual({ contentType: "image/png", upsert: false });
    expect(sent).toEqual({
      row: { path: "ideas/diagram.jpg", storagePath: path, type: "image/png", bytes: png.length, width: null, height: null },
    });
  });

  it("counts a file an earlier try already sent as sent, so Try again adds no second copy", async () => {
    const files = bucket({ error: storageError("409") });
    const sent = await sendFile(files, workspace, planned("a.jpg", jpeg));
    expect(files.upload).toHaveBeenCalledTimes(1);
    expect(sent).toMatchObject({ row: { path: "a.jpg", type: "image/jpeg" } });
  });

  it("skips, with why, a file it cannot read, an empty one, one too large, or one that is not the image it claims", async () => {
    const files = bucket();
    const unreadable = planned("gone.png", async () => {
      throw new Error("moved");
    });
    const huge = planned("huge.png", async () => new Blob([png, new Uint8Array(20 * 1024 * 1024)]));
    expect(await sendFile(files, workspace, unreadable)).toEqual({ skipped: "Could not be read." });
    expect(await sendFile(files, workspace, planned("empty.png", new Uint8Array()))).toEqual({ skipped: "Empty file." });
    expect(await sendFile(files, workspace, huge)).toEqual({ skipped: "Larger than 20 MB (21.0 MB)." });
    expect(await sendFile(files, workspace, planned("fake.png", new Uint8Array(ascii("<svg/>"))))).toEqual({
      skipped: "Not a readable JPEG, PNG, WebP, GIF or AVIF image.",
    });
    expect(files.upload).not.toHaveBeenCalled();
  });

  it("skips a file Storage turns away for its size or kind", async () => {
    const files = bucket({ error: storageError("413") });
    expect(await sendFile(files, workspace, planned("a.png", png))).toEqual({ skipped: "Storage did not accept this file." });
  });

  it("tries a failure on the way again, then says it failed rather than skip the file", async () => {
    const recovers = bucket({ error: storageError("500") }, { error: null });
    expect(await sendFile(recovers, workspace, planned("a.png", png))).toMatchObject({ row: { path: "a.png" } });

    const signedOut = bucket(
      { error: storageError("403") },
      { error: storageError("403") },
      { error: storageError("403") },
    );
    expect(await sendFile(signedOut, workspace, planned("a.png", png))).toEqual({ failed: true });
    expect(signedOut.upload).toHaveBeenCalledTimes(3);
  });
});

describe("parseFileRows", () => {
  const row = async (fields: Partial<FileRow> = {}): Promise<FileRow> => ({
    path: "img/a.png",
    storagePath: await storagePathFor(workspace, "img/a.png", "image/png"),
    type: "image/png",
    bytes: 10,
    width: 1,
    height: null,
    ...fields,
  });

  it("takes a batch of rows for the writer's own workspace", async () => {
    const rows = [await row()];
    expect(parseFileRows(rows, workspace)).toEqual(rows);
  });

  it("refuses any row it cannot trust", async () => {
    const other = "00000000-0000-4000-8000-000000000002";
    const bad = [
      await row({ storagePath: await storagePathFor(other, "img/a.png", "image/png") }),
      await row({ path: "../outside.png" }),
      await row({ path: "/root.png" }),
      await row({ type: "image/svg+xml" as FileRow["type"] }),
      await row({ type: "image/jpeg" }),
      await row({ bytes: 20 * 1024 * 1024 + 1 }),
      await row({ bytes: 0 }),
      await row({ width: 0 }),
      await row({ storagePath: `${workspace}/../x.png` }),
    ];
    for (const one of bad) expect(parseFileRows([one], workspace), JSON.stringify(one)).toBeNull();
    expect(parseFileRows([], workspace)).toBeNull();
    expect(parseFileRows("rows", workspace)).toBeNull();
    expect(parseFileRows(Array.from({ length: 51 }, () => bad[0]), workspace)).toBeNull();
  });
});
