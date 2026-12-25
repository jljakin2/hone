import type { CountedTag } from "@/lib/tags/queries";

// The words the Tags pages say about counts, and what a change will do.

export const number = (count: number) => count.toLocaleString("en-GB");

export const items = (count: number) => `${number(count)} ${count === 1 ? "item" : "items"}`;

const undoable = "You can undo it straight after.";

/** A tag's file from a vault is never dropped with text in it (migration 20261225140000). */
const fileStays = (tag: CountedTag) => (tag.filePath && tag.fileHasText ? " Its vault file has text in it, so that file stays in your exports." : "");

/** What deleting a tag does, in a line. The title has already named it. */
export function deleteLine(tag: CountedTag): string {
  const comesOff = tag.items === 0 ? "Nothing carries it." : `It comes off ${items(tag.items)}; the ${tag.items === 1 ? "item stays" : "items stay"}.`;
  return `${comesOff} ${undoable}${fileStays(tag)}`;
}

/** What merging one tag into another does, in a line, given how many items carry both. */
export function mergeLine(source: CountedTag, target: CountedTag, both: number): string {
  const moving = source.items - both;
  const change =
    moving === 0
      ? source.items === 0
        ? "Nothing carries the first tag, so no item changes."
        : "Every item already carries both, so no item changes."
      : `${items(moving)} ${moving === 1 ? "takes" : "take"} the tag${
          both ? ` and ${number(both)} already ${both === 1 ? "carries" : "carry"} both` : ""
        }, so it will be on ${number(target.items + moving)}.`;
  return `${change} ${undoable}${fileStays(source)}`;
}

/** How alike two tag names are: the words they share, and whether one starts or holds the other. */
export function alike(a: string, b: string): number {
  const one = a.toLowerCase();
  const other = b.toLowerCase();
  const words = (name: string) => name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const shared = words(one).filter((word) => words(other).includes(word)).length;
  return shared * 2 + (one.includes(other) || other.includes(one) ? 2 : 0) + (one.slice(0, 4) === other.slice(0, 4) ? 1 : 0);
}

/**
 * How well a tag's name answers what is typed to find it, from 0 (not at all)
 * to 1: the very name first, then names that start with it, then names with a
 * word that starts with it, then names that hold it.
 */
export function found(name: string, typed: string): number {
  const one = name.toLowerCase();
  const sought = typed.trim().toLowerCase();
  if (!sought || one === sought) return 1;
  if (one.startsWith(sought)) return 0.8;
  if (one.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(sought))) return 0.6;
  return one.includes(sought) ? 0.4 : 0;
}
