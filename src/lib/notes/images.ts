// Images in notes: which files are taken, where each is kept and how big it
// may be. Shared by the browser, which shrinks and uploads, and the server,
// which records and signs.

export const imageBucket = "note-images";

const extensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
} as const;

export type ImageType = keyof typeof extensions;

export const imageLimits = {
  /** The bucket refuses anything larger. */
  bytes: 10 * 1024 * 1024,
  /** A photo's long edge is brought down to this before it is sent. */
  edge: 2048,
  /** An image heavier than this is re-encoded even when it is small enough. */
  shrinkOver: 2 * 1024 * 1024,
  /** How long a signed address shows an image for. */
  signedSeconds: 60 * 60,
};

export function isImageType(type: string): type is ImageType {
  return Object.hasOwn(extensions, type);
}

export function imageExtension(type: ImageType): string {
  return extensions[type];
}

export function imagePath(workspaceId: string, noteId: string, fileId: string, type: ImageType): string {
  return `${workspaceId}/${noteId}/${fileId}.${imageExtension(type)}`;
}

/** A file directly in this note's folder, named as imagePath names it. */
export function isImagePathOf(path: string, workspaceId: string, noteId: string): boolean {
  const prefix = `${workspaceId}/${noteId}/`;
  return path.startsWith(prefix) && /^[0-9a-z-]+\.[a-z]+$/i.test(path.slice(prefix.length));
}

/** The size to redraw an image at before it is sent, or null to send it as it is. */
export function shrinkTo(width: number, height: number, bytes: number): { width: number; height: number } | null {
  const edge = Math.max(width, height);
  if (edge <= imageLimits.edge && bytes <= imageLimits.shrinkOver) return null;
  const scale = Math.min(1, imageLimits.edge / edge);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
