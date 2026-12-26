"use client";

import { XIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BoardArrow, BoardOrder, OrderProblem } from "@/lib/pieces/board-order";

type OrderProps = {
  order: BoardOrder;
  arrows: BoardArrow[];
  /** The text of each card on the board, by card id, in the order they sit. */
  names: Map<string, string>;
  /** Arrows whose removal is being saved. */
  removing: Set<string>;
  onDraw: (from: string, to: string) => void;
  onRemove: (arrow: BoardArrow) => void;
  /** Shows these cards on the board. */
  onShow: (cardIds: string[]) => void;
};

/**
 * The order of the piece as the writer's arrows give it, for them to check.
 * Whatever the arrows leave open is said in words; nothing is decided for them.
 */
export function ArrangeOrder({ order, arrows, names: texts, removing, onDraw, onRemove, onShow }: OrderProps) {
  const headingId = useId();
  const names = apart(texts);
  const name = (id: string) => names.get(id) ?? "";

  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-step-4"
    >
      {/* The panel around it says Order; this says where it comes from. */}
      <h2 id={headingId} className="sr-only">
        Order
      </h2>
      <p className="text-caption text-muted-foreground text-pretty">
        Read only from your arrows.
      </p>

      {order.items.length ? (
        <ol aria-label="Order from your arrows" className="flex flex-col gap-1">
          {order.items.map((item) => (
            <li
              key={item.cardId}
              className="flex items-baseline gap-2 text-sm"
              style={{ paddingInlineStart: `${item.depth * 1.25}rem` }}
            >
              <span className="min-w-6 shrink-0 text-xs text-muted-foreground tabular-nums">{item.number}</span>
              <span className="min-w-0">
                {name(item.cardId)}
                {item.alsoFollows.length > 0 && (
                  <span className="block text-xs text-muted-foreground">
                    Also after {item.alsoFollows.map((id) => `“${name(id)}”`).join(", ")}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        !arrows.length && (
          <p className="text-sm text-muted-foreground text-pretty">Draw an arrow from one card to another to set the order.</p>
        )
      )}

      {order.problems.length > 0 && (
        <ul aria-label="Not set by your arrows" className="flex flex-col gap-2">
          {order.problems.map((problem) => (
            <li
              key={problemKey(problem)}
              className="flex items-start justify-between gap-step-2 border-t pt-step-2 text-ui text-muted-foreground"
            >
              <span className="text-pretty">{problemText(problem, name)}</span>
              <Button
                variant="ghost"
                size="tap"
                onClick={() => onShow(problemCards(problem))}
              >
                Show
              </Button>
            </li>
          ))}
        </ul>
      )}

      {order.unconnected.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-medium text-muted-foreground text-balance">On the board, no arrows yet</h3>
          <ul aria-label="On the board, no arrows yet" className="flex flex-col gap-1 text-sm">
            {order.unconnected.map((id) => (
              <li key={id}>{name(id)}</li>
            ))}
          </ul>
        </div>
      )}

      {arrows.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-medium text-muted-foreground">Arrows</h3>
          <ul aria-label="Arrows" className="flex flex-col gap-px">
            {arrows.map((arrow) => (
              <li key={arrow.id} className="flex items-start gap-step-2 border-t py-step-1 text-ui first:border-t-0">
                {/* Both ends in full, one over the other: an arrow cut off before the card it leads to says nothing. */}
                <span
                  className="flex min-w-0 flex-1 flex-col py-step-1 text-pretty data-removing:text-muted-foreground data-removing:line-through"
                  data-removing={removing.has(arrow.id) || undefined}
                >
                  <span>{name(arrow.from)}</span>
                  <span className="text-muted-foreground">
                    <span aria-hidden="true">→ </span>
                    <span className="sr-only">to </span>
                    {name(arrow.to)}
                  </span>
                </span>
                <Button
                  variant="quiet"
                  size="icon-bar"
                  aria-label={`Remove arrow from ${name(arrow.from)} to ${name(arrow.to)}`}
                  title="Remove arrow"
                  onClick={() => onRemove(arrow)}
                >
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <DrawArrow names={names} arrows={arrows} onDraw={onDraw} />
    </section>
  );
}

/** Draws an arrow by picking two cards: the way without a mouse, and on a phone. */
function DrawArrow({
  names,
  arrows,
  onDraw,
}: {
  names: Map<string, string>;
  arrows: BoardArrow[];
  onDraw: (from: string, to: string) => void;
}) {
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const items = [...names].map(([value, label]) => ({ value, label }));
  if (items.length < 2) return null;

  const ready =
    from !== null &&
    to !== null &&
    from !== to &&
    names.has(from) &&
    names.has(to) &&
    !arrows.some((arrow) => arrow.from === from && arrow.to === to);

  return (
    <div className="flex flex-col gap-2 border-t pt-4">
      <h3 className="text-xs font-medium text-muted-foreground">Draw an arrow</h3>
      {[
        { label: "Arrow from", value: from, set: setFrom },
        { label: "Arrow to", value: to, set: setTo },
      ].map((pick) => (
        <Select key={pick.label} items={items} value={pick.value} onValueChange={(value) => pick.set(value)}>
          <SelectTrigger aria-label={pick.label} size="tap" className="w-full">
            <SelectValue placeholder={pick.label === "Arrow from" ? "From…" : "To…"} />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value} title={item.label}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      <Button
        size="tap"
        variant="outline"
        className="self-start"
        disabled={!ready}
        onClick={() => {
          if (!ready) return;
          onDraw(from, to);
          setFrom(null);
          setTo(null);
        }}
      >
        Draw arrow
      </Button>
    </div>
  );
}

/** Numbers cards that share their text, in the order they sit, so each can be told apart. */
function apart(texts: Map<string, string>) {
  const count = new Map<string, number>();
  for (const text of texts.values()) count.set(text, (count.get(text) ?? 0) + 1);
  const seen = new Map<string, number>();
  return new Map(
    [...texts].map(([id, text]) => {
      if ((count.get(text) ?? 0) < 2) return [id, text];
      const nth = (seen.get(text) ?? 0) + 1;
      seen.set(text, nth);
      return [id, `${text} (${nth})`];
    }),
  );
}

function problemKey(problem: OrderProblem) {
  if (problem.kind === "flows") return "flows";
  if (problem.kind === "branch") return `branch:${problem.after}`;
  if (problem.kind === "join") return `join:${problem.at}`;
  return `loop:${problem.cards.join(",")}`;
}

export function problemCards(problem: OrderProblem) {
  if (problem.kind === "flows") return problem.starts;
  if (problem.kind === "branch") return [problem.after, ...problem.cards];
  if (problem.kind === "join") return [...problem.from, problem.at];
  return problem.cards;
}

export function problemText(problem: OrderProblem, name: (id: string) => string) {
  if (problem.kind === "flows") {
    return `Your arrows make ${problem.starts.length} separate flows. Nothing sets which comes first, so they are listed by where they start, top to bottom.`;
  }
  if (problem.kind === "branch") {
    return `“${name(problem.after)}” points to ${problem.cards.length} cards: ${quoted(problem.cards, name).join(", ")}. No arrow sets their order, so they are listed by where they sit, top to bottom.`;
  }
  if (problem.kind === "join") {
    const at = `“${name(problem.at)}”`;
    return `Separate lines of arrows meet at ${at}: from ${and(quoted(problem.from, name))}. No arrow sets which comes first, so they are listed by where they start, top to bottom, with ${at} after them.`;
  }
  const more = problem.cards.length - (problem.cycle.length - 1);
  return `These arrows go round in a circle: ${problem.cycle.map(name).join(" → ")}.${more > 0 ? ` ${more} more ${more === 1 ? "card is" : "cards are"} caught in it.` : ""} Remove an arrow to set where it starts.`;
}

function quoted(ids: string[], name: (id: string) => string) {
  return ids.map((id) => `“${name(id)}”`);
}

function and(list: string[]) {
  return list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}
