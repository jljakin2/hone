"use client";

import { NoteRows, type NoteSection } from "@/components/library/note-rows";
import { useSharedDeletes } from "@/components/library/shared-deletes";
import type { PickedTag } from "@/components/library/tag-dialog";

/** What a card's menu needs to know: every tag, and the atomic essays in progress. */
export type MenuNeeds = { tags: PickedTag[]; essays: { id: string; claim: string }[] };

/** Old notes to come across again, each the card it is in its own list, with the same menu. */
export function MemoryCards(rows: { label: string; sections: NoteSection[] } & MenuNeeds) {
  // Cards say no date that is told from now.
  return <NoteRows {...rows} now={0} cards deletes={useSharedDeletes()} />;
}
