import {
  imageBucket,
  imageLimits,
  imagePath,
  isImageType,
  shrinkTo,
  type ImageType,
} from "@/lib/notes/images";
import { recordImage, removeCapture, type ShownImage } from "@/lib/notes/capture-actions";
import { createClient } from "@/lib/supabase/client";

export type Prepared = { blob: Blob; type: ImageType; width: number; height: number };

const unreadable = "Hone can't read that image.";

async function redraw(bitmap: ImageBitmap, width: number, height: number): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, width, height);
  // WebP keeps transparency; a browser that cannot write it gives PNG.
  return new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
}

/**
 * Gets an image ready to keep: its size read, a large photo brought down to
 * a 2048px long edge, and a kind of image the bucket does not take (such as
 * HEIC from an iPhone) redrawn as one it does, where the browser can read it.
 */
export async function prepareImage(file: Blob): Promise<Prepared | { error: string }> {
  if (!file.type.startsWith("image/")) return { error: "Only images can go in a capture." };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { error: unreadable };
  }
  try {
    const shrink = shrinkTo(bitmap.width, bitmap.height, file.size);
    if (!shrink && isImageType(file.type) && file.size <= imageLimits.bytes) {
      return { blob: file, type: file.type, width: bitmap.width, height: bitmap.height };
    }
    const size = shrink ?? { width: bitmap.width, height: bitmap.height };
    const blob = await redraw(bitmap, size.width, size.height);
    if (!blob || !isImageType(blob.type)) return { error: unreadable };
    if (blob.size > imageLimits.bytes) return { error: "That image is over 10 MB, even made smaller." };
    return { blob, type: blob.type, width: size.width, height: size.height };
  } finally {
    bitmap.close();
  }
}

const notSaved = "That image didn't save. Try again.";

/** An image on its way: the capture it goes in, where its file goes once known, and how to call it off. */
type Sending = { noteId: string; path?: string; controller: AbortController };
const sending = new Map<string, Sending>();

/** Notes an image setting off, by its file's name. Its signal says when signing out has called it off. */
export function startSending(fileId: string, noteId: string): AbortSignal {
  const controller = new AbortController();
  sending.set(fileId, { noteId, controller });
  return controller.signal;
}

export function doneSending(fileId: string) {
  sending.delete(fileId);
}

/**
 * On signing out, while the writer is still signed in: stops every image on
 * its way, takes back any file of theirs that got there, and the capture made
 * for it if nothing else is in it. Signing out waits no longer than `within`.
 */
export async function callOffSending(within = 1000): Promise<void> {
  const calledOff = [...sending.values()];
  sending.clear();
  if (!calledOff.length) return;
  for (const { controller } of calledOff) controller.abort();
  const paths = calledOff.flatMap(({ path }) => (path ? [path] : []));
  const cleanUp = Promise.allSettled([
    paths.length ? files().remove(paths) : undefined,
    ...[...new Set(calledOff.map(({ noteId }) => noteId))].map((noteId) => removeCapture(noteId)),
  ]);
  await Promise.race([cleanUp, new Promise((resolve) => setTimeout(resolve, within))]);
}

// Each upload's request carries the signal of the image it sends, so calling
// it off stops the file on the wire, not only the page waiting for it.
function sendingFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const image = [...sending.values()].find(({ path }) => path && url.includes(path));
  return fetch(input, image ? { ...init, signal: image.controller.signal } : init);
}

function files() {
  return createClient({ fetch: sendingFetch }).storage.from(imageBucket);
}

function whenCalledOff(signal: AbortSignal | undefined): Promise<{ cancelled: true }> {
  return new Promise((resolve) => {
    if (!signal) return;
    if (signal.aborted) resolve({ cancelled: true });
    signal.addEventListener("abort", () => resolve({ cancelled: true }));
  });
}

export type Uploaded = { error?: string; refused?: true; image?: ShownImage; cancelled?: true };

/**
 * Puts a prepared image in the note's folder and records it, for `writer`.
 * The file's name is chosen when the image is picked, so an upload that a
 * reload cut off can be sent again and find its file already there. A file
 * that cannot be recorded is taken back out; one called off by signing out is
 * taken back by `callOffSending`.
 */
export async function uploadImage(
  writer: string,
  workspaceId: string,
  noteId: string,
  fileId: string,
  prepared: Prepared,
  signal?: AbortSignal,
): Promise<Uploaded> {
  if (signal?.aborted) return { cancelled: true };
  const path = imagePath(workspaceId, noteId, fileId, prepared.type);
  const image = sending.get(fileId);
  if (image) image.path = path;
  const calledOff = whenCalledOff(signal);
  for (let attempt = 0; ; attempt++) {
    const sent = await Promise.race([
      files().upload(path, prepared.blob, { contentType: prepared.type, upsert: false }),
      calledOff,
    ]);
    if ("cancelled" in sent || signal?.aborted) return { cancelled: true };
    if (!sent.error || alreadyThere(sent.error)) break;
    // A refusal stays a refusal; a failure on the way is tried again, a little later each time.
    if (refused(sent.error) || attempt >= retryWaits.length) return { error: notSaved };
    const later = await Promise.race([
      new Promise<null>((resolve) => setTimeout(() => resolve(null), retryWaits[attempt])),
      calledOff,
    ]);
    if (later) return later;
  }
  const recorded: Uploaded = await recordImage(writer, noteId, {
    path,
    type: prepared.type,
    bytes: prepared.blob.size,
    width: prepared.width,
    height: prepared.height,
  }).catch(() => ({ error: notSaved }));
  // Refused because someone else is signed in now: they could not take it back.
  if (!recorded.image && !recorded.refused) await files().remove([path]).catch(() => undefined);
  return recorded;
}

/** How long to wait before each further try at sending a file. */
const retryWaits = [500, 1500];

function statusOf(error: Error): number | null {
  return "statusCode" in error ? Number(error.statusCode) : null;
}

function alreadyThere(error: Error): boolean {
  return statusOf(error) === 409;
}

function refused(error: Error): boolean {
  const status = statusOf(error);
  return status !== null && status >= 400 && status < 500;
}
