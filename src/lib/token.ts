/**
 * A short mark of some words, the same wherever it is made, so the page and
 * the server can tell whether two copies hold the same words without sending
 * both. Not a secret and not for security: it only answers "did this change?".
 */
export function tokenOf(words: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < words.length; i++) {
    const code = words.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}.${words.length}`;
}

/**
 * Whether the server's copy changed somewhere else since this device last saw
 * it: it is neither what the device is sending nor any copy the device knew.
 * Words kept before copies were compared come without `bases` and are taken as they are.
 */
export function changedElsewhere(stored: string, sending: string, bases: string[] | undefined): boolean {
  return bases !== undefined && stored !== sending && !bases.includes(stored);
}

export function isBases(value: unknown): value is string[] | undefined {
  return value === undefined || (Array.isArray(value) && value.length <= 16 && value.every((one) => typeof one === "string" && one.length <= 40));
}
