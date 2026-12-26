import { randomUUID } from "node:crypto";

import { Skeleton } from "@/components/ui/skeleton";
import { getBoard, getNoteBodies, getParagraphs } from "@/lib/pieces/queries";
import { itemKey, type WriteItem } from "@/lib/pieces/write-points";
import { createClient } from "@/lib/supabase/server";

import { ClaimSkeleton } from "./claim-field";
import { EssayPage } from "./essay-page";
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
      claim={piece.claim}
      items={items}
      cards={board.cards}
      arrows={board.arrows}
      paragraphs={paragraphs}
      gone={gone}
      noteBodies={Object.fromEntries(bodies)}
    />
  );
}

/** The page's place while it loads: the claim's line and a few lines of prose, in the column they will be in. */
export function WriteSkeleton() {
  return (
    <EssayPage>
      <div aria-hidden="true" className="flex flex-col gap-step-5">
        <ClaimSkeleton />
        {[0, 1, 2].map((paragraph) => (
          <div key={paragraph} className="flex flex-col gap-step-3 pb-step-5">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))}
      </div>
    </EssayPage>
  );
}
