import { sourceTypes, type Kind, type SourceType } from "@/lib/notes/kinds";

import { shelfOf } from "./shelf";
import type { VaultText } from "./sort";

/** How many of a vault's files sit on each shelf, for the import's result and the re-sort's. */
export type ShelfCounts = {
  /** Notes in Primitives, by kind. */
  primitives: Partial<Record<Kind, number>>;
  sources: Record<SourceType | "other", number>;
  atomicEssays: number;
  inbox: number;
  tagFiles: number;
  templates: number;
  /** Notes in no folder Hone knows. */
  other: number;
};

type Shelved = { path: string; kind: Kind | null; inInbox: boolean; sourceType: SourceType | null };

export function countShelves(notes: Shelved[], texts: Pick<VaultText, "shelf">[]): ShelfCounts {
  const counts: ShelfCounts = {
    primitives: {},
    sources: { ...(Object.fromEntries(sourceTypes.map((type) => [type, 0])) as Record<SourceType, number>), other: 0 },
    atomicEssays: 0,
    inbox: 0,
    tagFiles: texts.filter((text) => text.shelf === "tag").length,
    templates: texts.filter((text) => text.shelf === "template").length,
    other: 0,
  };
  for (const { path, kind, inInbox, sourceType } of notes) {
    if (inInbox) counts.inbox++;
    else if (kind === "source") counts.sources[sourceType ?? "other"]++;
    else if (kind === "atomic_essay") counts.atomicEssays++;
    else if (kind === null || shelfOf(path) === null) counts.other++;
    else counts.primitives[kind] = (counts.primitives[kind] ?? 0) + 1;
  }
  return counts;
}
