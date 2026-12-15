"use client";

import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { ArrowUpRightIcon, FileTextIcon, LightbulbIcon, Undo2Icon } from "lucide-react";
import Link from "next/link";
import { createContext, use } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { type Kind, kindLabels } from "@/lib/notes/kinds";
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
  return item.noteKind ? `Note, ${item.noteKind}: ${item.text}` : `Note: ${item.text}`;
}

/** The kind of card in words, shown on it: colour is never the only sign. */
export function kindLine(item: ArrangeItem) {
  if (item.kind === "idea") return "Idea";
  return item.noteKind ? `Note · ${kindLabels[item.noteKind]}` : "Note";
}

export const BoardContext = createContext<{ pieceId: string; returnToTray: (cardId: string) => void } | null>(null);

/**
 * A card on the board. An idea is a plain card with a light bulb; a note has a
 * heavy left edge, a page icon and a way to open it. Both say what they are.
 * Arrows leave from the bottom and arrive at the top.
 */
export function BoardCard({ id, data, selected }: NodeProps<CardNode>) {
  const board = use(BoardContext);
  const { item } = data;
  const Icon = item.kind === "idea" ? LightbulbIcon : FileTextIcon;

  return (
    <div
      data-card={item.kind}
      className={cn(
        "flex w-56 flex-col gap-1.5 rounded-lg border bg-card p-3 text-card-foreground shadow-xs transition-shadow",
        item.kind === "note" && "border-s-4 border-s-foreground/70 bg-muted/40",
        selected && "ring-3 ring-ring/50",
      )}
    >
      <Handle type="target" position={Position.Top} />
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{kindLine(item)}</span>
        {item.kind === "note" && board && (
          <Link
            href={`${noteFromPiece(item.id, board.pieceId)}&step=arrange`}
            className={cn(buttonVariants({ variant: "ghost", size: "icon-xs" }), "nodrag")}
            aria-label={`Open ${item.text}`}
            title="Open the note"
          >
            <ArrowUpRightIcon />
          </Link>
        )}
        {/* React Flow leaves a press inside .nodrag to the button instead of dragging the card. */}
        <span className="nodrag flex">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Put ${item.text} back in the tray`}
            title="Back to the tray"
            onClick={() => board?.returnToTray(id)}
          >
            <Undo2Icon />
          </Button>
        </span>
      </div>
      <p className={cn("line-clamp-4 text-sm", item.kind === "note" && "font-medium")}>{item.text}</p>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
