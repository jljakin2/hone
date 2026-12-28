"use client";

import { TagPanel, type TagSaves, useNoteTags } from "@/components/notes/note-tags";
import type { CountedTag, Tag } from "@/lib/notes/queries";
import { addPieceTag, createPieceTag, removePieceTag } from "@/lib/pieces/actions";

const saves: TagSaves = { add: addPieceTag, remove: removePieceTag, create: createPieceTag };

/** The tags on an essay written in Hone, in its panel: every tag the writer has, to tick on and off. */
export function PieceTags({ pieceId, tags, allTags }: { pieceId: string; tags: Tag[]; allTags: CountedTag[] }) {
  return <TagPanel shared={useNoteTags({ noteId: pieceId, noteTags: tags, allTags, saves })} />;
}
