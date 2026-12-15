"use client";

import { FileTextIcon, LightbulbIcon, PlusIcon } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";

import { type ArrangeItem, itemKey, kindLine } from "./board-card";

/** The data a tray item carries when it is dragged onto the board. */
export const trayDragType = "application/x-hone-tray-item";

/**
 * The ideas and gathered notes not on the board yet. Each can be dragged onto
 * the board, or placed with its button.
 */
export function ArrangeTray({
  items,
  placed,
  busy,
  onPlace,
}: {
  items: ArrangeItem[];
  /** How many cards are on the board. */
  placed: number;
  busy: boolean;
  onPlace: (item: ArrangeItem) => void;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
      <h2 id={headingId} className="text-sm font-medium">
        Tray
      </h2>
      {items.length ? (
        <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
          {items.map((item) => {
            const Icon = item.kind === "idea" ? LightbulbIcon : FileTextIcon;
            return (
              <li
                key={itemKey(item)}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(trayDragType, itemKey(item));
                  event.dataTransfer.effectAllowed = "move";
                }}
                className="flex w-56 shrink-0 cursor-grab items-start gap-2 rounded-lg border bg-card p-2 text-sm active:cursor-grabbing lg:w-auto"
              >
                <Icon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">{kindLine(item)}</span>
                  <span className="line-clamp-2">{item.text}</span>
                </div>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  disabled={busy}
                  aria-label={`Place ${item.text} on the board`}
                  title="Place on the board"
                  onClick={() => onPlace(item)}
                >
                  <PlusIcon />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground text-pretty">
          {placed ? "Everything is on the board." : "Ideas and gathered notes wait here until they go on the board."}
        </p>
      )}
    </section>
  );
}
