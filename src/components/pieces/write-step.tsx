import { randomUUID } from "node:crypto";

import { Skeleton } from "@/components/ui/skeleton";
import { getBoard, getNoteBodies, getParagraphs } from "@/lib/pieces/queries";
import { itemKey, type WriteItem } from "@/lib/pieces/write-points";
import { createClient } from "@/lib/supabase/server";

import { pieceFrom } from "./screens";
import { Write, type WriteParagraph } from "./write";

export async function WriteStep({ params }: { params: Promise<{ id: string }> }) {
  const piece = await pieceFrom(params);
  const supabase = await createClient();
  const [board, stored, bodies] = await Promise.all([
    getBoard(supabase, piece.id),
    getParagraphs(supabase, piece.id),
    getNoteBodies(
      supabase,
      piece.notes.map((note) => note.id),
    ),
  ]);

  const items: WriteItem[] = [
    ...piece.ideas.map((idea) => ({ kind: "idea" as const, id: idea.id, text: idea.body, noteKind: null })),
    ...piece.notes.map((note) => ({ kind: "note" as const, id: note.id, text: note.title, noteKind: note.kind })),
  ];
  // Every idea and note gets a paragraph; one with nothing written yet gets a new id, saved with its first words.
  const paragraphs: Record<string, WriteParagraph> = {};
  for (const item of items) {
    const found = stored.find((one) => (item.kind === "idea" ? one.ideaId === item.id : one.noteId === item.id));
    paragraphs[itemKey(item)] = found
      ? { place: { id: found.id, ideaId: found.ideaId, noteId: found.noteId }, paragraph: { placed: found.placed, taken: found.taken } }
      : {
          place: { id: randomUUID(), ideaId: item.kind === "idea" ? item.id : null, noteId: item.kind === "note" ? item.id : null },
          paragraph: { placed: [], taken: [] },
        };
  }
  const gone = stored
    .filter((one) => !one.ideaId && !one.noteId)
    .map((one) => ({ place: { id: one.id, ideaId: null, noteId: null }, paragraph: { placed: one.placed, taken: one.taken } }));

  return (
    <Write
      key={piece.id}
      pieceId={piece.id}
      items={items}
      cards={board.cards}
      arrows={board.arrows}
      paragraphs={paragraphs}
      gone={gone}
      noteBodies={Object.fromEntries(bodies)}
    />
  );
}

export function WriteSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-1 gap-8 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)_18rem]">
      <div className="hidden flex-col gap-2 lg:flex">
        <Skeleton className="h-4 w-12" />
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-6 w-full" />
        ))}
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
        {[0, 1].map((row) => (
          <Skeleton key={row} className="h-28 w-full" />
        ))}
      </div>
      <Skeleton className="hidden h-40 w-full xl:block" />
    </div>
  );
}
