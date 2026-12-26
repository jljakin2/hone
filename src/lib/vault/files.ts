import { alreadyThere, retryWaits, statusOf } from "@/lib/storage-errors";

// Images, videos, PDFs and audio from a vault: which files come in, where each
// is kept, and how one is sent. A file comes in as its original bytes, never
// redrawn or made smaller, so an export can write it back exactly. A HEIC
// photo also gets a JPEG copy, only for showing. Shared by the browser, which
// sends, and the server, which records and signs.

export const fileBucket = "vault-files";

export const fileLimits = {
  /** The largest image that comes in. */
  bytes: 20 * 1024 * 1024,
  /** The largest video, PDF or audio file that comes in; the bucket refuses anything larger. */
  largeBytes: 50 * 1024 * 1024,
  /** How long a signed address reads a file for. */
  signedSeconds: 60 * 60,
};

const extensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "application/pdf": "pdf",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
  "audio/aac": "aac",
} as const;

export type FileType = keyof typeof extensions;

export function isFileType(type: unknown): type is FileType {
  return typeof type === "string" && Object.hasOwn(extensions, type);
}

export type Family = "image" | "video" | "pdf" | "audio";

export const familyOf = (type: FileType): Family => (type === "application/pdf" ? "pdf" : (type.split("/")[0] as Family));

export const isVideo = (type: FileType) => familyOf(type) === "video";

/** Browsers other than Safari cannot draw these, so a JPEG copy is shown in their place. */
export const isHeic = (type: FileType) => type === "image/heic" || type === "image/heif";

/** The most bytes a file of this kind may have. */
export const limitFor = (type: FileType) => (familyOf(type) === "image" ? fileLimits.bytes : fileLimits.largeBytes);

const byExtension: Record<string, FileType> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  pdf: "application/pdf",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  flac: "audio/flac",
  aac: "audio/aac",
};

const notShown: Record<string, string> = {
  tif: "TIFF image. Hone doesn’t show this kind of image yet.",
  tiff: "TIFF image. Hone doesn’t show this kind of image yet.",
  bmp: "BMP image. Hone doesn’t show this kind of image yet.",
  svg: "SVG image. Hone doesn’t show this kind of image yet.",
  "3gp": "Audio. Hone plays MP3, M4A, WAV, Ogg, Opus, FLAC and AAC.",
  ...Object.fromEntries(
    ["m4v", "mkv", "ogv", "avi"].map((ext) => [ext, "Video. Hone plays MP4, WebM and MOV videos."]),
  ),
};

const extensionOf = (path: string) => /\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? "";

/**
 * What becomes of a file that is not a note: a file Hone keeps, by its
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

/** How many of a file's first bytes `sniff` reads: a PDF may start with other bytes before its `%PDF-`. */
export const sniffBytes = 1024;

const heicBrands = ["heic", "heix", "heim", "heis", "hevc", "hevx"];

/** What the first bytes say the file is, whatever its name says. */
export function sniff(bytes: Uint8Array): FileType | null {
  const at = (offset: number, ...values: number[]) => values.every((value, i) => bytes[offset + i] === value);
  const text = (offset: number, value: string) => at(offset, ...[...value].map((c) => c.charCodeAt(0)));
  const brand = (...brands: string[]) => brands.some((one) => text(4, `ftyp${one}`));
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (text(0, "GIF87a") || text(0, "GIF89a")) return "image/gif";
  if (text(0, "RIFF") && text(8, "WEBP")) return "image/webp";
  if (text(0, "RIFF") && text(8, "WAVE")) return "audio/wav";
  if (brand("avif", "avis")) return "image/avif";
  if (brand(...heicBrands)) return "image/heic";
  if (brand("mif1", "msf1", "heif")) {
    // A still or a sequence in a HEIF box; its other brands say whether it is AV1, which is AVIF.
    const boxEnd = Math.min(bytes.length, (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]);
    for (let offset = 16; offset + 4 <= boxEnd; offset += 4) if (text(offset, "avif") || text(offset, "avis")) return "image/avif";
    return "image/heif";
  }
  if (brand("M4A ", "M4B ")) return "audio/mp4";
  if (text(4, "ftypqt  ") || ["moov", "mdat", "wide", "free", "skip"].some((box) => text(4, box))) return "video/quicktime";
  // Raw photos and other boxes are of the same kind: only the video brands are videos.
  if (brand("isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "dash")) return "video/mp4";
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return "video/webm";
  if (text(0, "OggS")) return "audio/ogg";
  if (text(0, "fLaC")) return "audio/flac";
  if (text(0, "ID3")) return "audio/mpeg";
  // An MPEG audio frame starts with eleven set bits; its layer bits are 00 for AAC and something else for MP3.
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return (bytes[1] & 0x06) === 0 ? "audio/aac" : "audio/mpeg";
  const pdf = [..."%PDF-"].map((c) => c.charCodeAt(0));
  for (let offset = 0; offset + pdf.length <= Math.min(bytes.length, sniffBytes); offset++) if (at(offset, ...pdf)) return "application/pdf";
  return null;
}

/** Where a vault file is kept: fixed by its path, so a file sent twice lands in one place. */
export async function storagePathFor(workspaceId: string, sourcePath: string, type: FileType): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sourcePath.toLowerCase()));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${workspaceId}/${hex}.${extensions[type]}`;
}

/** Where a HEIC photo's JPEG copy is kept: beside it, under its own path. */
export const previewPathFor = (storagePath: string) => `${storagePath}.jpg`;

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
  /** A HEIC photo's JPEG copy; null where it could not be drawn. */
  previewPath?: string | null;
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

/** Draws a HEIC photo as a JPEG, or throws. */
export type HeicDecoder = (blob: Blob) => Promise<Blob>;

/** The decoder is large, so it is fetched only when a vault has a HEIC photo. */
export async function loadHeicDecoder(): Promise<HeicDecoder> {
  const { heicTo } = await import("heic-to");
  return (blob) => heicTo({ blob, type: "image/jpeg", quality: 0.85 });
}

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

async function imageDimensions(blob: Blob): Promise<{ width: number; height: number } | null> {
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
 * Puts one object in the bucket. One already at its path, sent by an earlier
 * try, counts as sent. Storage turning it away for its size or kind is
 * "refused"; any other failure is tried again, then "failed".
 */
async function put(bucket: Bucket, path: string, blob: Blob, type: string): Promise<"sent" | "refused" | "failed"> {
  // Storage takes a Blob's own type, which the browser guessed from the name.
  const body = new Blob([blob], { type });
  for (let attempt = 0; ; attempt++) {
    let error: Error | null;
    try {
      ({ error } = await bucket.upload(path, body, { contentType: type, upsert: false }));
    } catch (thrown) {
      error = thrown instanceof Error ? thrown : new Error(String(thrown));
    }
    if (!error || alreadyThere(error)) return "sent";
    // Anything but these, such as a sign-in that ran out, stops the run for Try again rather than skip a file.
    const status = statusOf(error);
    if (status === 413 || status === 415) return "refused";
    if (attempt >= retryWaits.length) return "failed";
    await wait(retryWaits[attempt]);
  }
}

const notReadable: Record<Family, string> = {
  image: "Not a readable JPEG, PNG, WebP, GIF, AVIF or HEIC image.",
  video: "Not a readable MP4, WebM or MOV video.",
  pdf: "Not a readable PDF.",
  audio: "Not a readable MP3, M4A, WAV, Ogg, FLAC or AAC audio file.",
};

/**
 * What a file is by its own bytes, or why it cannot come in: one that cannot
 * be read, is empty, is too large or is not the kind its name says. Checking a
 * folder and sending its files both read a file through this, so nothing is
 * promised that the sending would leave out.
 */
export async function readFile(file: PlannedFile): Promise<{ blob: Blob; type: FileType } | { skipped: string }> {
  let blob: Blob;
  let head: Uint8Array;
  try {
    blob = await file.blob();
    head = new Uint8Array(await blob.slice(0, sniffBytes).arrayBuffer());
  } catch {
    return { skipped: "Could not be read." };
  }
  if (blob.size === 0) return { skipped: "Empty file." };
  const named = fileKind(file.path);
  const family = named !== null && "type" in named ? familyOf(named.type) : "image";
  let type = sniff(head);
  if (family === "audio" && named && "type" in named) {
    // M4A audio often carries an MP4 brand.
    if (type === "video/mp4") type = "audio/mp4";
    // An ID3 tag may start any kind of audio file, not only an MP3: its name says which.
    if (type === "audio/mpeg" && String.fromCharCode(...head.subarray(0, 3)) === "ID3") type = named.type;
  }
  // A file is what its bytes say, as long as that is the family its name says.
  if (!type || familyOf(type) !== family) return { skipped: notReadable[family] };
  if (blob.size > limitFor(type)) return { skipped: tooLarge(blob.size, type) };
  return { blob, type };
}

/**
 * Sends one file as its own bytes, and a HEIC photo's JPEG copy beside it. A
 * file that cannot be read, is too large, is not the kind its name says, or
 * that Storage turns away for its size or kind is skipped with a reason; any
 * other failure is tried again, then reported as failed. A HEIC photo the
 * browser cannot draw still comes in, with no copy.
 */
export async function sendFile(
  bucket: Bucket,
  workspaceId: string,
  file: PlannedFile,
  loadDecoder: () => Promise<HeicDecoder> = loadHeicDecoder,
): Promise<Sent> {
  const read = await readFile(file);
  if ("skipped" in read) return read;
  const { blob, type } = read;

  const storagePath = await storagePathFor(workspaceId, file.path, type);
  const sent = await put(bucket, storagePath, blob, type);
  if (sent === "refused") return { skipped: "Storage did not accept this file." };
  if (sent === "failed") return { failed: true };

  const row: FileRow = { path: file.path, storagePath, type, bytes: blob.size, width: null, height: null };
  if (isVideo(type)) Object.assign(row, await videoDimensions(blob));
  else if (familyOf(type) === "image" && !isHeic(type)) Object.assign(row, await imageDimensions(blob));
  else if (isHeic(type)) {
    row.previewPath = null;
    let decode: HeicDecoder;
    try {
      decode = await loadDecoder();
    } catch {
      // The decoder did not arrive: Try again fetches it again, rather than record the photo as one that can't be shown.
      return { failed: true };
    }
    let copy: Blob | null = null;
    try {
      copy = await decode(blob);
    } catch {
      // Brought in all the same; the note says it can't be shown.
    }
    if (copy?.size) {
      const previewPath = previewPathFor(storagePath);
      const copied = await put(bucket, previewPath, copy, "image/jpeg");
      if (copied === "failed") return { failed: true };
      if (copied === "sent") {
        row.previewPath = previewPath;
        Object.assign(row, await imageDimensions(copy));
      }
    }
  }
  return { row };
}

const uuid = "[\\da-f]{8}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{12}";
const storagePathPattern = new RegExp(`^${uuid}/[\\da-f]{64}\\.(${[...new Set(Object.values(extensions))].join("|")})$`);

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
      dimension(r.height) &&
      (r.previewPath === undefined ||
        r.previewPath === null ||
        (isHeic(r.type) && r.previewPath === previewPathFor(r.storagePath)))
    );
  });
  return ok ? (value as FileRow[]) : null;
}
