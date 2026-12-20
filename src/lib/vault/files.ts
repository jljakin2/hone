import { alreadyThere, retryWaits, statusOf } from "@/lib/storage-errors";

// Images and videos from a vault: which files come in, where each is kept, and how one is
// sent. A file comes in as its original bytes, never redrawn or made smaller,
// so an export can write it back exactly. Shared by the browser, which sends,
// and the server, which records and signs.

export const fileBucket = "vault-files";

export const fileLimits = {
  /** The largest image that comes in. */
  bytes: 20 * 1024 * 1024,
  /** The largest video that comes in; the bucket refuses anything larger. */
  videoBytes: 50 * 1024 * 1024,
  /** How long a signed address reads a file for. */
  signedSeconds: 60 * 60,
};

const extensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
} as const;

export type FileType = keyof typeof extensions;

export function isFileType(type: unknown): type is FileType {
  return typeof type === "string" && Object.hasOwn(extensions, type);
}

export const isVideo = (type: FileType) => type.startsWith("video/");

/** The most bytes a file of this kind may have. */
export const limitFor = (type: FileType) => (isVideo(type) ? fileLimits.videoBytes : fileLimits.bytes);

const byExtension: Record<string, FileType> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

const notShown: Record<string, string> = {
  heic: "HEIC image. Hone doesn’t show this kind of image yet.",
  heif: "HEIF image. Hone doesn’t show this kind of image yet.",
  tif: "TIFF image. Hone doesn’t show this kind of image yet.",
  tiff: "TIFF image. Hone doesn’t show this kind of image yet.",
  bmp: "BMP image. Hone doesn’t show this kind of image yet.",
  svg: "SVG image. Hone doesn’t show this kind of image yet.",
  pdf: "PDF. Hone doesn’t show PDFs yet.",
  ...Object.fromEntries(
    ["mp3", "m4a", "wav", "ogg", "oga", "flac", "aac", "opus", "3gp"].map((ext) => [ext, "Audio. Hone doesn’t play audio yet."]),
  ),
  ...Object.fromEntries(
    ["m4v", "mkv", "ogv", "avi"].map((ext) => [ext, "Video. Hone plays MP4, WebM and MOV videos."]),
  ),
};

const extensionOf = (path: string) => /\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? "";

/**
 * What becomes of a file that is not a note: an image Hone keeps, by its
 * extension; a kind it lists with a reason; or null, for anything else.
 */
export function fileKind(path: string): { type: FileType } | { reason: string } | null {
  const extension = extensionOf(path);
  if (Object.hasOwn(byExtension, extension)) return { type: byExtension[extension] };
  if (Object.hasOwn(notShown, extension)) return { reason: notShown[extension] };
  return null;
}

/** A size as a person reads it: 512 bytes, 34 KB, 12.3 MB. */
export function size(bytes: number): string {
  if (bytes < 1000) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  if (bytes < 1000 * 1000) return `${Math.round(bytes / 1000)} KB`;
  if (bytes < 1000 * 1000 * 1000) return `${(bytes / 1000 / 1000).toFixed(1)} MB`;
  return `${(bytes / 1000 / 1000 / 1000).toFixed(1)} GB`;
}

export const tooLarge = (bytes: number, type: FileType) =>
  `Larger than ${limitFor(type) / 1024 / 1024} MB (${size(bytes)}).`;

/** What the first bytes say the file is, whatever its name says. */
export function sniff(bytes: Uint8Array): FileType | null {
  const at = (offset: number, ...values: number[]) => values.every((value, i) => bytes[offset + i] === value);
  const text = (offset: number, value: string) => at(offset, ...[...value].map((c) => c.charCodeAt(0)));
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (text(0, "GIF87a") || text(0, "GIF89a")) return "image/gif";
  if (text(0, "RIFF") && text(8, "WEBP")) return "image/webp";
  if (text(4, "ftypavif") || text(4, "ftypavis")) return "image/avif";
  if (text(4, "ftypqt  ") || ["moov", "mdat", "wide", "free", "skip"].some((box) => text(4, box))) return "video/quicktime";
  // Audio, raw photos and HEIC are boxes of the same kind: only the video brands are videos.
  if (["isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "dash"].some((brand) => text(4, `ftyp${brand}`))) return "video/mp4";
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return "video/webm";
  return null;
}

/** Where a vault file is kept: fixed by its path, so a file sent twice lands in one place. */
export async function storagePathFor(workspaceId: string, sourcePath: string, type: FileType): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sourcePath.toLowerCase()));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${workspaceId}/${hex}.${extensions[type]}`;
}

/** A file in the vault, waiting to be sent. */
export type PlannedFile = { path: string; size: number; blob: () => Promise<Blob> };

/** What is recorded once a file is in the bucket. */
export type FileRow = {
  path: string;
  storagePath: string;
  type: FileType;
  bytes: number;
  width: number | null;
  height: number | null;
};

/** The part of a Storage bucket a file is sent through. */
export type Bucket = {
  upload: (
    path: string,
    body: Blob,
    options: { contentType: string; upsert: false },
  ) => Promise<{ error: Error | null }>;
};

export type Sent = { row: FileRow } | { skipped: string } | { failed: true };

/** A video's frame size, read by the browser from the start of the file. */
function videoDimensions(blob: Blob): Promise<{ width: number; height: number } | null> {
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") return Promise.resolve(null);
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(blob);
    const done = (read: { width: number; height: number } | null) => {
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(read);
    };
    const timer = setTimeout(() => done(null), 5000);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => done(video.videoWidth && video.videoHeight ? { width: video.videoWidth, height: video.videoHeight } : null);
    video.onerror = () => done(null);
    video.src = url;
  });
}

async function dimensions(blob: Blob, type: FileType): Promise<{ width: number; height: number } | null> {
  if (isVideo(type)) return videoDimensions(blob);
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(blob);
    const read = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return read;
  } catch {
    return null;
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends one file as its own bytes. A file already at its path, sent by an
 * earlier try, counts as sent. A file that cannot be read, is too large, is
 * not the image its name says, or that Storage turns away for its size or
 * kind is skipped with a reason; any other failure is tried again, then
 * reported as failed.
 */
export async function sendFile(bucket: Bucket, workspaceId: string, file: PlannedFile): Promise<Sent> {
  let blob: Blob;
  let head: Uint8Array;
  try {
    blob = await file.blob();
    head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  } catch {
    return { skipped: "Could not be read." };
  }
  if (blob.size === 0) return { skipped: "Empty file." };
  const named = fileKind(file.path);
  const video = named !== null && "type" in named && isVideo(named.type);
  const type = sniff(head);
  // A file is what its bytes say, as long as that is the family its name says.
  if (!type || isVideo(type) !== video) {
    return { skipped: video ? "Not a readable MP4, WebM or MOV video." : "Not a readable JPEG, PNG, WebP, GIF or AVIF image." };
  }
  if (blob.size > limitFor(type)) return { skipped: tooLarge(blob.size, type) };

  const storagePath = await storagePathFor(workspaceId, file.path, type);
  // Storage takes a Blob's own type, which the browser guessed from the name.
  const body = new Blob([blob], { type });
  for (let attempt = 0; ; attempt++) {
    let error: Error | null;
    try {
      ({ error } = await bucket.upload(storagePath, body, { contentType: type, upsert: false }));
    } catch (thrown) {
      error = thrown instanceof Error ? thrown : new Error(String(thrown));
    }
    if (!error || alreadyThere(error)) break;
    // Too large, or not a kind the bucket takes. Anything else, such as a
    // sign-in that ran out, stops the run for Try again rather than skip a file.
    const status = statusOf(error);
    if (status === 413 || status === 415) return { skipped: "Storage did not accept this file." };
    if (attempt >= retryWaits.length) return { failed: true };
    await wait(retryWaits[attempt]);
  }

  const read = await dimensions(blob, type);
  return {
    row: {
      path: file.path,
      storagePath,
      type,
      bytes: blob.size,
      width: read?.width ?? null,
      height: read?.height ?? null,
    },
  };
}

const uuid = "[\\da-f]{8}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{12}";
const storagePathPattern = new RegExp(`^${uuid}/[\\da-f]{64}\\.(jpg|png|webp|gif|avif|mp4|webm|mov)$`);

/** A vault path inside the folder: no absolute path, no "..", nothing an unzip could put elsewhere. */
export const insideFolder = (path: string) =>
  path.length <= 1000 &&
  !path.includes("\\") &&
  path.split("/").every((part) => part !== "" && part !== "." && part !== "..");

const dimension = (value: unknown) => value === null || (Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 100_000);

export const filesPerBatch = 50;

/** Checks a batch of rows from the browser, as if it came from anyone, because it can. */
export function parseFileRows(value: unknown, workspaceId: string): FileRow[] | null {
  if (!Array.isArray(value) || !value.length || value.length > filesPerBatch) return null;
  const ok = value.every((row: unknown) => {
    if (typeof row !== "object" || row === null) return false;
    const r = row as Record<string, unknown>;
    return (
      typeof r.path === "string" &&
      insideFolder(r.path) &&
      isFileType(r.type) &&
      typeof r.storagePath === "string" &&
      storagePathPattern.test(r.storagePath) &&
      r.storagePath.startsWith(`${workspaceId}/`) &&
      r.storagePath.endsWith(`.${extensions[r.type]}`) &&
      Number.isInteger(r.bytes) &&
      (r.bytes as number) >= 1 &&
      (r.bytes as number) <= limitFor(r.type) &&
      dimension(r.width) &&
      dimension(r.height)
    );
  });
  return ok ? (value as FileRow[]) : null;
}
