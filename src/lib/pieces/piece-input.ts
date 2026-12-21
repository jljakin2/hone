export const claimMax = 500;
export const ideaMax = 500;
export const brainDumpMax = 100_000;

/** One line of the writer's own words: line breaks become spaces, ends trimmed. */
function oneLine(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value.replace(/\s*[\r\n]+\s*/g, " ").trim();
}

/** The working claim. It may be empty: a first guess can come later. */
export function parseClaim(value: unknown): string | null {
  const claim = oneLine(value);
  if (claim === null || claim.length > claimMax) return null;
  return claim;
}

/** One loose idea. An idea has at least one character. */
export function parseIdea(value: unknown): string | null {
  const idea = oneLine(value);
  if (!idea || idea.length > ideaMax) return null;
  return idea;
}
