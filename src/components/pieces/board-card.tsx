"use client";

import {
  Handle,
  type Node,
  type NodeProps,
  NodeToolbar,
  Position,
  useViewportStore,
} from "@xyflow/react";
import { ArrowUpRightIcon, SplitIcon, Undo2Icon } from "lucide-react";
import Link from "next/link";
import { createContext, use } from "react";

import { iconName, icons } from "@/components/shell/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { type Kind, noteLine, thingOf } from "@/lib/notes/kinds";
import { cn } from "@/lib/utils";

import { noteFromPiece } from "./gathered-notes";

/** What a card on the board holds: one of the writer's ideas, or a gathered note. */
export type ArrangeItem =
  | { kind: "idea"; id: string; text: string }
  | { kind: "note"; id: string; text: string; noteKind: Kind | null };

export type CardNode = Node<{ item: ArrangeItem }, "card">;

/** An idea and a note may share an id, so the kind is part of the key. */
export function itemKey(item: Pick<ArrangeItem, "kind" | "id">) {
  return `${item.kind}:${item.id}`;
}

/** The card's name for a screen reader, which also says what kind of card it is. */
export function cardName(item: ArrangeItem) {
  if (item.kind === "idea") return `Idea: ${item.text}`;
  return `${noteLine(item.noteKind)}: ${item.text}`;
}

/** The kind of card in words, shown on it: colour is never the only sign. */
export function kindLine(item: ArrangeItem) {
  if (item.kind === "idea") return "Idea";
  return noteLine(item.noteKind);
}

export const BoardContext = createContext<{
  pieceId: string;
  returnToTray: (cardId: string) => void;
  /** The number the arrows give each card in the order, by card id. */
  numbers?: Map<string, string>;
  /** What the arrows leave open at a card, in words, by card id. */
  open?: Map<string, string>;
  /** On a phone a picked card's actions stand at the foot of the board, not over the card. */
  docked?: boolean;
} | null>(null);

// An arrow starts at any side of a card. Each handle is a place a finger or
// a pointer can land on, drawn as a dot, and shown only on a card that is
// pointed at or picked.
const sides = [Position.Top, Position.Right, Position.Bottom, Position.Left];
const handleStyle = { width: "var(--handle)", height: "var(--handle)", background: "none", border: 0 };
const handleClass =
  "nodrag flex items-center justify-center opacity-0 transition-opacity [--handle:1.75rem] group-hover/card:opacity-100 group-data-picked/card:opacity-100 focus-visible:opacity-100 pointer-coarse:[--handle:2.75rem] after:size-2 after:rounded-full after:bg-foreground after:ring-2 after:ring-background [&.connectingto]:opacity-100 motion-reduce:transition-none";
// The room a card's actions need over it, below the bar.
const toolbarRoom = 64;
// Half the width of those actions, with a little to spare: two for a note, one for an idea.
const toolbarReach = { note: 180, idea: 100 };

/**
 * A card on the board. An idea is a plain card with a light bulb; a note has a
 * heavy left edge, a page icon and a way to open it. Both say what they are,
 * and carry the number the arrows give them. An arrow is drawn from any side.
 * What can be done to a card comes up over it once it is picked, or under it
 * where there is no room over it, at a size that does not shrink with the
 * board.
 */
export function BoardCard({ id, data, selected, width, positionAbsoluteX = 0, positionAbsoluteY = 0 }: NodeProps<CardNode>) {
  const board = use(BoardContext);
  const cramped = useViewportStore((flow) => positionAbsoluteY * flow.transform[2] + flow.transform[1] < toolbarRoom);
  // And held inside the board at its sides: over a card by an edge it lines up with that edge of the card.
  const reach = data.item.kind === "note" ? toolbarReach.note : toolbarReach.idea;
  const align = useViewportStore((flow) => {
    const zoom = flow.transform[2];
    const centre = (positionAbsoluteX + (width ?? 224) / 2) * zoom + flow.transform[0];
    return centre - reach < 0 ? "start" : centre + reach > flow.width ? "end" : "center";
  });
  const { item } = data;
  const Icon = item.kind === "idea" ? icons.ideas : icons[iconName(item.noteKind)];
  const number = board?.numbers?.get(id);
  const open = board?.open?.get(id);

  return (
    <div
      data-card={item.kind}
      data-picked={selected || undefined}
      className={cn(
        "group/card flex w-56 flex-col gap-step-1 rounded-lg border bg-card p-step-3 text-card-foreground shadow-xs transition-shadow",
        item.kind === "note" && "border-s-4 border-s-foreground/70 bg-muted/40",
        selected && "border-ring ring-2 ring-ring",
      )}
    >
      {sides.map((side) => (
        <Handle key={side} id={side} type="source" position={side} style={handleStyle} className={handleClass} />
      ))}
      <div className="flex h-4 items-center gap-step-1 text-caption text-muted-foreground">
        <Icon
          aria-hidden="true"
          className="size-3.5 shrink-0"
          strokeWidth={1.5}
        />
        <span className="min-w-0 flex-1 truncate">{kindLine(item)}</span>
        {open && (
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  tabIndex={0}
                  role="img"
                  aria-label={`The order is open here. ${open}`}
                  className="nodrag flex size-4 items-center justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                />
              }
            >
              <SplitIcon
                aria-hidden="true"
                className="size-3.5"
                strokeWidth={1.5}
              />
            </TooltipTrigger>
            <TooltipContent className="max-w-72 text-pretty">
              {open}
            </TooltipContent>
          </Tooltip>
        )}
        {number && (
          <span className="shrink-0 tabular-nums">
            <span className="sr-only">Number </span>
            {number}
          </span>
        )}
      </div>
      <p
        className={cn(
          // A card is read from across the board: its words are the size of the page's own.
          "line-clamp-4 text-body leading-snug",
          item.kind === "note" && "font-medium",
        )}
      >
        {item.text}
      </p>
      {!board?.docked && (
        <NodeToolbar
          isVisible={selected}
          position={cramped ? Position.Bottom : Position.Top}
          align={align}
          offset={8}
          className="flex items-center gap-step-1 rounded-lg border bg-popover p-step-1 shadow-md"
        >
          <CardActions id={id} item={item} />
        </NodeToolbar>
      )}
    </div>
  );
}

/** What can be done to a picked card: open it, if it is a primitive, and take it off the board. */
export function CardActions({ id, item }: { id: string; item: ArrangeItem }) {
  const board = use(BoardContext);
  return (
    <>
      {item.kind === "note" && board && (
        <Link
          href={`${noteFromPiece(item.id, board.pieceId)}&step=arrange`}
          className={cn(buttonVariants({ variant: "ghost", size: "tap" }))}
          aria-label={`Open ${item.text}`}
        >
          <ArrowUpRightIcon aria-hidden="true" strokeWidth={1.5} data-icon="inline-start" />
          Open the {thingOf(item.noteKind)}
        </Link>
      )}
      <Button
        type="button"
        variant="ghost"
        size="tap"
        aria-label={`Put ${item.text} back in the tray`}
        onClick={() => board?.returnToTray(id)}
      >
        <Undo2Icon aria-hidden="true" strokeWidth={1.5} data-icon="inline-start" />
        Take off the board
      </Button>
    </>
  );
}
