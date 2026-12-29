"use client";

import { PlusIcon } from "lucide-react";
import { useId } from "react";

import { iconName, icons } from "@/components/shell/icons";
import { Button } from "@/components/ui/button";

import { type ArrangeItem, itemKey, kindLine } from "./board-card";

/** The data a tray item carries when it is dragged onto the board. */
export const trayDragType = "application/x-hone-tray-item";

/**
 * The ideas and gathered notes not on the board yet, behind the board's Add
 * card. Each can be dragged onto the board, or placed with a press.
 */
export function ArrangeTray({
  items,
  placed,
  onPlace,
}: {
  items: ArrangeItem[];
  /** How many cards are on the board. */
  placed: number;
  onPlace: (item: ArrangeItem) => void;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-step-1"
    >
      <div className="flex h-heading items-center gap-step-2 px-step-1 text-caption text-muted-foreground">
        <h2 id={headingId} className="font-medium text-balance">
          Tray
        </h2>
        {items.length > 0 && <span className="tabular-nums">{items.length}</span>}
      </div>
      {items.length ? (
        <ul className="flex flex-col">
          {items.map((item) => {
            const Icon = item.kind === "idea" ? icons.ideas : icons[iconName(item.noteKind)];
            return (
              <li
                key={itemKey(item)}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(trayDragType, itemKey(item));
                  event.dataTransfer.effectAllowed = "move";
                }}
                className="group/card relative flex min-h-touch cursor-grab items-start gap-step-2 rounded-md px-step-1 py-step-2 text-ui hover:bg-accent active:cursor-grabbing"
              >
                <Icon
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                  strokeWidth={1.5}
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-caption text-muted-foreground">
                    {kindLine(item)}
                  </span>
                  <span className="line-clamp-2">{item.text}</span>
                </div>
                <Button
                  variant="quiet"
                  size="icon-sm"
                  aria-label={`Place ${item.text} on the board`}
                  title="Place on the board"
                  // The whole row places the card; the button is what the keyboard lands on.
                  className="after:absolute after:inset-0"
                  onClick={() => onPlace(item)}
                >
                  <PlusIcon aria-hidden="true" strokeWidth={1.5} />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-step-1 pb-step-2 text-ui text-muted-foreground text-pretty">
          {placed
            ? "Everything is on the board."
            : "Ideas and gathered primitives wait here until they go on the board."}
        </p>
      )}
    </section>
  );
}
