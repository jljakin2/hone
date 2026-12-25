import type { CountedTag } from "@/lib/tags/queries";

// The words the Tags page says about counts and about a tag's file from a vault.

export const number = (count: number) => count.toLocaleString("en-GB");

export const items = (count: number) => `${number(count)} ${count === 1 ? "item" : "items"}`;

/**
 * What a merge or a delete does with the tag's file from the vault, in a
 * sentence, as the database does it (migration 20261225140000). Null for a
 * tag made in Hone.
 */
export function fileLine(tag: CountedTag, into?: CountedTag): string | null {
  if (!tag.filePath) return null;
  if (!into) {
    return tag.fileHasText
      ? `Its file from your vault, ${tag.filePath}, has text in it, so exports keep it, and importing one brings “${tag.name}” back.`
      : `Its file from your vault, ${tag.filePath}, leaves your exports too.`;
  }
  if (!into.filePath) return `Its file from your vault, ${tag.filePath}, becomes the file for “${into.name}”, and links to it follow.`;
  return tag.fileHasText
    ? `In your vault, links to ${tag.filePath} will point at ${into.filePath}. The file has text in it, so exports keep it, and importing one brings “${tag.name}” back, on nothing.`
    : `In your vault, links to ${tag.filePath} will point at ${into.filePath}, and the file leaves your exports.`;
}
