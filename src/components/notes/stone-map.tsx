"use client";

import { CheckIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { linkActions, WithMenu } from "@/components/shell/menu";
import { Stone } from "@/components/ui/stone";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { arrive, expectedNow } from "@/lib/motion";
import { type Box, placeStones, type Side, type StoneNote, type Stones } from "@/lib/notes/stones";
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
  /** Says what the middle stone is, before its title: "This primitive". */
  centreLabel: string;
  /** Names the list of near stones. */
  nearLabel: string;
  hrefFor: (noteId: string) => string;
  pick?: Picking | null;
};

/** A stone's title: up to three lines, the rest named on hover and focus. */
function Label({ title }: { title: string }) {
  return (
    <span data-stone-label className="line-clamp-3 min-w-0 wrap-anywhere">
      {title}
    </span>
  );
}

/** Opens the canvas on this note, which is in the middle of the map. */
function centreOnOpen(canvas: HTMLDivElement | null) {
  if (canvas) canvas.scrollLeft = (canvas.scrollWidth - canvas.clientWidth) / 2;
}

/** The name a note's map is expected under, when a link just made will show on it. */
export const stonesOf = (noteId: string) => `stones:${noteId}`;

/** A stone just linked, and the lines and stones that come with it, land on the map once the server has sent them. */
function useNewStones(stones: Stones) {
  const map = useRef<HTMLDivElement>(null);
  const known = useRef(new Set<string>());
  useLayoutEffect(() => {
    const marks = [...(map.current?.querySelectorAll("[data-stone]") ?? [])];
    const nameOf = (mark: Element) => mark.getAttribute("data-stone")!;
    const fresh = marks.filter((mark) => !known.current.has(nameOf(mark)));
    known.current = new Set(marks.map(nameOf));
    const due = fresh.length ? expectedNow(stonesOf(stones.centre.id)) : null;
    if (due) for (const mark of fresh) arrive(mark, due.mode);
  }, [stones]);
  return map;
}

/**
 * The map itself: this note in the middle, the notes linked to it on its two
 * sides, joined to it by solid lines, and the notes one step further out
 * beyond them, joined by dashed lines to the near stone that reaches them
 * first. Essays that use this note sit among the near stones as squared
 * stones and open the essay. Each title wraps to three lines; one longer than that is cut there
 * and named in full on hover or focus. Size, outline and line tell the rings
 * apart, not colour. Each stone but this note opens its note, or while picking
 * is a toggle.
 *
 * The map has one width. Where its column is narrower, as in a phone's sheet,
 * the same stones are an outline instead: each linked note, with the notes one
 * step beyond it under it.
 */
export function StoneMap({ stones, label, centreLabel, nearLabel, hrefFor, pick = null }: StoneMapProps) {
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const placed = placeStones(stones, measured);
  const map = useNewStones(stones);
  // Each stone's drawn height, so the map makes room for a title that wraps
  // further than guessed, as one can once the font has loaded.
  const [observer] = useState(() =>
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver((entries) =>
          setMeasured((current) => {
            let next = current;
            for (const entry of entries) {
              const id = (entry.target as HTMLElement).dataset.stoneId!;
              const height = Math.ceil(entry.borderBoxSize[0].blockSize);
              if (current[id] !== height) next = { ...next, [id]: height };
            }
            return next;
          }),
        ),
  );
  const measure = (element: HTMLLIElement | null) => {
    if (!element || !observer) return;
    observer.observe(element);
    return () => observer.unobserve(element);
  };
  const { centre } = placed;
  const centreStone = stoneProps(centre.id, pick);

  // Placed from its inner edge, so a stone on the left grows leftwards.
  const at = (side: Side, box: Box) => ({
    top: box.y,
    width: box.width,
    ...(side === "right" ? { left: box.x } : { right: placed.width - box.x - box.width }),
  });

  // `row`: in the outline, where each stone is a row of its own and a finger's height on a touch screen.
  const stone = (note: StoneNote, ring: "near" | "far" | "essay", side: Side, row = false) => {
    const toggle = ring === "essay" ? null : stoneProps(note.id, pick);
    // An essay opens the essay. It is not a note, so it cannot be picked.
    const action =
      ring === "essay" ? (pick ? { disabled: true } : { href: `/pieces/${note.id}` }) : toggle ? toggle.props : { href: hrefFor(note.id) };
    const shown = (
      <Tooltip>
        <TooltipTrigger
          render={
            <Stone
              ring={ring}
              className={cn(side === "left" && "flex-row-reverse", row && "pointer-coarse:min-h-touch pointer-coarse:items-center")}
              {...action}
            />
          }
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
    if (!("href" in action) || !action.href) return shown;
    return (
      <WithMenu label={`More for ${note.title}`} groups={[linkActions(action.href)]}>
        <span className="contents">{shown}</span>
      </WithMenu>
    );
  };

  return (
    <div ref={map} className="@container rounded-xl border bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-size-[16px_16px]">
      <div
        ref={centreOnOpen}
        data-stone-canvas
        className="overflow-x-auto overscroll-x-contain @max-[34.5rem]:hidden"
      >
        <div
          role="group"
          aria-label={label}
          className="relative mx-auto"
          style={{ width: placed.width, height: placed.height }}
        >
          <svg
            aria-hidden="true"
            className="absolute inset-0 fill-none"
            width={placed.width}
            height={placed.height}
            viewBox={`0 0 ${placed.width} ${placed.height}`}
          >
            {placed.lines.map((line) => (
              <path
                key={`${line.ring}-${line.to}`}
                data-to={line.to}
                data-stone={`${line.ring}-${line.to}`}
                d={line.d}
                className={line.ring === "near" ? "stroke-foreground/35" : "stroke-foreground/30"}
                strokeWidth={line.ring === "near" ? 1.25 : 1}
                strokeDasharray={line.ring === "far" ? "3 3" : undefined}
              />
            ))}
          </svg>

          <div
            className="absolute flex -translate-x-1/2 -translate-y-1/2 justify-center text-center"
            style={{ left: centre.x, top: centre.y, width: centre.box.width }}
          >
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
              <p
                data-slot="stone"
                className="w-fit max-w-full rounded-2xl border-2 border-foreground bg-background px-2.5 py-0.5 text-xs leading-4 font-medium"
              >
                <span className="sr-only">{centreLabel}: </span>
                <Label title={centre.title} />
              </p>
            )}
          </div>

          <ul aria-label={nearLabel}>
            {placed.near.map((note) => (
              <li
                key={note.id}
                ref={measure}
                data-stone-id={note.id}
                data-stone={`near-${note.id}`}
                className={cn("absolute flex", note.side === "left" && "justify-end text-end")}
                style={at(note.side, note.box)}
              >
                {stone(note, "near", note.side)}
              </li>
            ))}
          </ul>
          {placed.essays.length > 0 && (
            <ul aria-label="Atomic essays that use this">
              {placed.essays.map((essay) => (
                <li
                  key={essay.id}
                  ref={measure}
                  data-stone-id={essay.id}
                  className={cn("absolute flex", essay.side === "left" && "justify-end text-end")}
                  style={at(essay.side, essay.box)}
                >
                  {stone(essay, "essay", essay.side)}
                </li>
              ))}
            </ul>
          )}
          <ul aria-label="One step further out">
            {placed.far.map((note) => (
              <li
                key={note.id}
                ref={measure}
                data-stone-id={note.id}
                data-stone={`far-${note.id}`}
                className={cn("absolute flex", note.side === "left" && "justify-end text-end")}
                style={at(note.side, note.box)}
              >
                {stone(note, "far", note.side)}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {/* Where the map does not fit, as in a phone's sheet: the same stones as an outline, each linked note with the notes one step beyond it under it. */}
      <ul aria-label={nearLabel} className="flex flex-col gap-step-3 p-step-3 @min-[34.5rem]:hidden">
        {[...stones.near, ...stones.essays].map((note, index) => {
          const near = index < stones.near.length;
          const beyond = stones.far.filter((far) => far.from[0] === note.id);
          return (
            <li key={note.id} data-stone={`near-${note.id}`} className="flex flex-col items-start gap-step-2">
              <div className="flex w-full items-center">
                {stone(note, near ? "near" : "essay", "right", true)}
              </div>
              {beyond.length > 0 && (
                <ul aria-label={`One step further from ${note.title}`} className="ms-3 flex flex-col items-start gap-1 border-s border-dashed border-foreground/30 ps-3">
                  {beyond.map((far) => (
                    <li key={far.id} className="flex">
                      {stone(far, "far", "right", true)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <div aria-hidden="true" className="flex gap-4 px-3 pb-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-step-2">
          <span className="w-4 border-t border-foreground/40" />
          Linked
        </span>
        <span className="flex items-center gap-step-2">
          <span className="w-4 border-t border-dashed border-foreground/40" />
          One step further
        </span>
        {placed.essays.length > 0 && (
          <span className="flex items-center gap-step-2">
            <span className="h-2.5 w-3 rounded-xs border border-s-2 border-s-foreground/60" />
            Atomic essay
          </span>
        )}
      </div>
    </div>
  );
}
