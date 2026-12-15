import type { Kind } from "@/lib/notes/kinds";

import { type BoardArrow, type OrderProblem, readOrder } from "./board-order";
import type { BoardCard } from "./queries";

// The points the writer writes under, in the order their arrows set on the
// board. Whatever the arrows do not place is listed apart, with the reason.

/** One of the piece's ideas or gathered notes. */
export type WriteItem = { kind: "idea" | "note"; id: string; text: string; noteKind: Kind | null };

/** An idea and a note may share an id, so the kind is part of the key. */
export function itemKey(item: Pick<WriteItem, "kind" | "id">) {
  return `${item.kind}:${item.id}`;
}

export type Point = { item: WriteItem; number: string; depth: number };

export type Apart = {
  item: WriteItem;
  /** On the board with no arrows, caught in a loop of arrows, or still in the tray. */
  why: "no-arrows" | "loop" | "tray";
};

export type Points = {
  points: Point[];
  /** What the arrows leave open, by card id, as the Arrange step says it. */
  problems: OrderProblem[];
  apart: Apart[];
  /** The text of the card with this id. */
  name: (cardId: string) => string;
};

export function readPoints(items: WriteItem[], cards: BoardCard[], arrows: BoardArrow[]): Points {
  const itemOf = new Map<string, WriteItem>();
  for (const card of cards) {
    const item = items.find((one) => (one.kind === "idea" ? one.id === card.ideaId : one.id === card.noteId));
    if (item) itemOf.set(card.id, item);
  }
  const order = readOrder(
    cards.filter((card) => itemOf.has(card.id)),
    arrows,
  );
  const item = (cardId: string) => itemOf.get(cardId) as WriteItem;

  const onBoard = new Set(itemOf.values());
  const apart: Apart[] = [
    ...order.unconnected.map((id) => ({ item: item(id), why: "no-arrows" as const })),
    ...order.problems.flatMap((problem) =>
      problem.kind === "loop" ? problem.cards.map((id) => ({ item: item(id), why: "loop" as const })) : [],
    ),
    ...items.filter((one) => !onBoard.has(one)).map((one) => ({ item: one, why: "tray" as const })),
  ];

  return {
    points: order.items.map((one) => ({ item: item(one.cardId), number: one.number, depth: one.depth })),
    problems: order.problems,
    apart,
    name: (cardId) => itemOf.get(cardId)?.text ?? "",
  };
}
