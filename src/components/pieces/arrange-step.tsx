import { Skeleton } from "@/components/ui/skeleton";
import { getBoard } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";

import { Arrange, type PlacedCard } from "./arrange";
import type { ArrangeItem } from "./board-card";
import { pieceFrom } from "./screens";

// Apart from the other steps' screens, so only Arrange loads the board's code.

export async function ArrangeStep({ params }: { params: Promise<{ id: string }> }) {
  const piece = await pieceFrom(params);
  const board = await getBoard(await createClient(), piece.id);

  const items: ArrangeItem[] = [
    ...piece.ideas.map((idea) => ({ kind: "idea" as const, id: idea.id, text: idea.body })),
    ...piece.notes.map((note) => ({ kind: "note" as const, id: note.id, text: note.title, noteKind: note.kind })),
  ];
  const cards = board.cards.flatMap((card): PlacedCard[] => {
    const item = items.find((one) => (one.kind === "idea" ? one.id === card.ideaId : one.id === card.noteId));
    return item ? [{ id: card.id, item, x: card.x, y: card.y }] : [];
  });
  const drawn = new Set(cards.map((card) => card.id));
  const arrows = board.arrows.filter((arrow) => drawn.has(arrow.from) && drawn.has(arrow.to));
  return <Arrange key={piece.id} pieceId={piece.id} items={items} cards={cards} arrows={arrows} />;
}

export function ArrangeSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-1 gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)_17rem]">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-12" />
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-14 w-full" />
        ))}
      </div>
      <Skeleton className="h-[60vh] w-full" />
      <Skeleton className="hidden h-40 w-full xl:block" />
    </div>
  );
}
