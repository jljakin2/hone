"use client";

import {
  Handle,
  type Node,
  type NodeProps,
  NodeToolbar,
  Position,
} from "@xyflow/react";
import {
  ArrowUpRightIcon,
  FileTextIcon,
  LightbulbIcon,
  SplitIcon,
  Undo2Icon,
} from "lucide-react";
import Link from "next/link";
import { createContext, use } from "react";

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
} | null>(null);

/**
 * A card on the board. An idea is a plain card with a light bulb; a note has a
 * heavy left edge, a page icon and a way to open it. Both say what they are,
 * and carry the number the arrows give them. Arrows leave from the bottom and
 * arrive at the top. What can be done to a card comes up over it once it is
 * picked, at a size that does not shrink with the board.
 */
export function BoardCard({ id, data, selected }: NodeProps<CardNode>) {
  const board = use(BoardContext);
  const { item } = data;
  const Icon = item.kind === "idea" ? LightbulbIcon : FileTextIcon;
  const number = board?.numbers?.get(id);
  const open = board?.open?.get(id);

  return (
    <div
      data-card={item.kind}
      className={cn(
        "flex w-56 flex-col gap-step-1 rounded-lg border bg-card p-step-3 text-card-foreground shadow-xs transition-shadow",
        item.kind === "note" && "border-s-4 border-s-foreground/70 bg-muted/40",
        selected && "border-ring ring-2 ring-ring",
      )}
    >
      <Handle type="target" position={Position.Top} />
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
          "line-clamp-4 text-ui",
          item.kind === "note" && "font-medium",
        )}
      >
        {item.text}
      </p>
      <Handle type="source" position={Position.Bottom} />
      <NodeToolbar
        isVisible={selected}
        position={Position.Top}
        offset={8}
        className="flex items-center gap-step-1 rounded-lg border bg-popover p-step-1 shadow-md"
      >
        {item.kind === "note" && board && (
          <Link
            href={`${noteFromPiece(item.id, board.pieceId)}&step=arrange`}
            className={buttonVariants({ variant: "ghost", size: "tap" })}
            aria-label={`Open ${item.text}`}
          >
            <ArrowUpRightIcon
              aria-hidden="true"
              strokeWidth={1.5}
              data-icon="inline-start"
            />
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
          <Undo2Icon
            aria-hidden="true"
            strokeWidth={1.5}
            data-icon="inline-start"
          />
          Take off the board
        </Button>
      </NodeToolbar>
    </div>
  );
}
