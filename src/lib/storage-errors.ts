// How Storage says why a file was not sent, for the code that sends files.

/** How long to wait before each further try at sending a file. */
export const retryWaits = [500, 1500];

export function statusOf(error: Error): number | null {
  return "statusCode" in error ? Number(error.statusCode) : null;
}

/** A file is already at that path: one an earlier try sent. */
export function alreadyThere(error: Error): boolean {
  return statusOf(error) === 409;
}

export function refused(error: Error): boolean {
  const status = statusOf(error);
  return status !== null && status >= 400 && status < 500;
}
