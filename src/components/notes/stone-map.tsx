"use client";

import { CheckIcon } from "lucide-react";

import { Stone } from "@/components/ui/stone";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { StoneNote, Stones } from "@/lib/notes/stones";
import { cn } from "@/lib/utils";

export const pickCount = 2;

export type Picking = {
  picked: string[];
  toggle: (id: string) => void;
};

/** In picking, a stone is a toggle; otherwise it opens its note. */
function stoneProps(id: string, picking: Picking | null) {
  if (!picking) return null;
  const pressed = picking.picked.includes(id);
  return {
    pressed,
    props: {
      "aria-pressed": pressed,
      disabled: !pressed && picking.picked.length >= pickCount,
      onClick: () => picking.toggle(id),
    },
  };
}

type StoneMapProps = {
  stones: Stones;
  /** Names the map for a screen reader. */
  label: string;
  /** Says what the middle stone is, before its title: "This note". */
  centreLabel: string;
  /** Names the list of near stones. */
  nearLabel: string;
  hrefFor: (noteId: string) => string;
  pick?: Picking | null;
};

/** A stone's title: up to two lines, the rest named on hover and focus. */
function Label({ title }: { title: string }) {
  return (
    <span data-stone-label className="line-clamp-2 min-w-0">
      {title}
    </span>
  );
}

/**
 * The map itself: this note at the top, the notes linked to it under it, and
 * under each of those the notes one step further that it reaches first. Each
 * stone has a line to itself, so its whole title shows, wrapped to two lines;
 * one longer than that is cut there and named in full on hover or focus. A
 * solid line joins the near stones to this note and a dashed one joins the
 * far stones to theirs; size and outline tell them apart, not colour. Each
 * stone but this note opens its note, or while picking is a toggle.
 */
export function StoneMap({ stones, label, centreLabel, nearLabel, hrefFor, pick = null }: StoneMapProps) {
  const { centre, near, far } = stones;
  const centreStone = stoneProps(centre.id, pick);
  const under = (id: string) => far.filter((stone) => stone.from[0] === id);

  const stone = (note: StoneNote, ring: "near" | "far") => {
    const toggle = stoneProps(note.id, pick);
    return (
      <Tooltip>
        <TooltipTrigger
          render={<Stone ring={ring} {...(toggle ? toggle.props : { href: hrefFor(note.id) })} />}
        >
          {ring === "far" ? (
            // Picked, the hollow stone fills and gains a ring.
            <span
              aria-hidden="true"
              className={cn(
                "size-2.5 shrink-0 rounded-full border-2 border-muted-foreground bg-background group-hover/stone:border-foreground",
                toggle?.pressed && "border-foreground bg-foreground ring-2 ring-foreground ring-offset-2 ring-offset-background",
              )}
            />
          ) : (
            toggle?.pressed && <CheckIcon aria-hidden="true" className="size-3 shrink-0" />
          )}
          <Label title={note.title} />
        </TooltipTrigger>
        <TooltipContent>{note.title}</TooltipContent>
      </Tooltip>
    );
  };

  return (
    <div role="group" aria-label={label} className="flex flex-col">
      {centreStone ? (
        <Tooltip>
          <TooltipTrigger
            render={<Stone ring="centre" {...centreStone.props} />}
            aria-label={`${centreLabel}: ${centre.title}`}
          >
            {centreStone.pressed && <CheckIcon aria-hidden="true" className="size-3 shrink-0" />}
            <Label title={centre.title} />
          </TooltipTrigger>
          <TooltipContent>{centre.title}</TooltipContent>
        </Tooltip>
      ) : (
        <p className="w-fit max-w-full rounded-2xl border-2 border-foreground bg-background px-2.5 py-0.5 text-xs leading-4 font-medium">
          <span className="sr-only">{centreLabel}: </span>
          <Label title={centre.title} />
        </p>
      )}

      <ul aria-label={nearLabel} className="ms-3 flex flex-col gap-2 border-s border-foreground/30 pt-2 ps-3">
        {near.map((note) => {
          const further = under(note.id);
          return (
            <li key={note.id} className="flex min-w-0 flex-col gap-1.5">
              {stone(note, "near")}
              {further.length > 0 && (
                <ul
                  aria-label={`One step further from ${note.title}`}
                  className="ms-3 flex flex-col gap-1 border-s border-dashed border-foreground/25 ps-3"
                >
                  {further.map((farNote) => (
                    <li key={farNote.id} className="flex min-w-0">
                      {stone(farNote, "far")}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
