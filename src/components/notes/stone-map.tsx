"use client";

import { CheckIcon } from "lucide-react";
import Link from "next/link";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Point, Stones } from "@/lib/notes/stones";
import { cn } from "@/lib/utils";

// A picked stone has a heavy outline and a tick, not only a change of colour.
const pickedClass = "aria-pressed:border-2 aria-pressed:border-foreground aria-pressed:font-medium";

const at = ({ x, y }: Point) => ({ left: `${x}%`, top: `${y}%` });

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
    button: (
      <button
        type="button"
        aria-pressed={pressed}
        disabled={!pressed && picking.picked.length >= pickCount}
        onClick={() => picking.toggle(id)}
      />
    ),
  };
}

type StoneMapProps = {
  stones: Stones;
  /** Names the map for a screen reader. */
  label: string;
  /** Says what the middle stone is, before its title: "This note". */
  centreLabel: string;
  /** Names the list of stones on the near ring. */
  nearLabel: string;
  hrefFor: (noteId: string) => string;
  pick?: Picking | null;
};

/**
 * The map itself: the middle stone, a near ring of labelled stones joined to
 * it, and a far ring of small hollow stones named on hover or focus. Size,
 * outline and a dashed line tell the rings apart, not colour. Each stone but
 * the middle one opens its note, or while picking is a toggle.
 */
export function StoneMap({ stones, label, centreLabel, nearLabel, hrefFor, pick = null }: StoneMapProps) {
  const { centre, near, far, labelWidth } = stones;
  const position = new Map(near.map((stone) => [stone.id, stone]));
  const middle = { x: 50, y: 50 };
  const centreStone = stoneProps(centre.id, pick);

  return (
    <div role="group" aria-label={label} className="relative mx-auto aspect-square w-full max-w-sm">
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
        {near.map((stone) => (
          <line
            key={stone.id}
            x1={middle.x}
            y1={middle.y}
            x2={stone.x}
            y2={stone.y}
            vectorEffect="non-scaling-stroke"
            className="stroke-foreground/30"
          />
        ))}
        {far.flatMap((stone) =>
          stone.from.map((id) => {
            const from = position.get(id)!;
            return (
              <line
                key={`${id}-${stone.id}`}
                x1={from.x}
                y1={from.y}
                x2={stone.x}
                y2={stone.y}
                vectorEffect="non-scaling-stroke"
                strokeDasharray="3 3"
                className="stroke-foreground/25"
              />
            );
          }),
        )}
      </svg>

      {centreStone ? (
        <Tooltip>
          <TooltipTrigger
            render={centreStone.button}
            aria-label={`${centreLabel}: ${centre.title}`}
            style={{ ...at(middle), maxWidth: "36%" }}
            className={cn(
              "absolute flex w-max -translate-1/2 items-center gap-1 rounded-full border-2 border-foreground bg-background px-2.5 py-0.5 text-xs leading-4 font-medium outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
              pickedClass,
            )}
          >
            {centreStone.pressed && <CheckIcon aria-hidden="true" className="size-3 shrink-0" />}
            <span className="truncate">{centre.title}</span>
          </TooltipTrigger>
          <TooltipContent>{centre.title}</TooltipContent>
        </Tooltip>
      ) : (
        <p
          style={{ ...at(middle), maxWidth: "36%" }}
          className="absolute w-max -translate-1/2 truncate rounded-full border-2 border-foreground bg-background px-2.5 py-0.5 text-xs leading-4 font-medium"
        >
          <span className="sr-only">{centreLabel}: </span>
          <span>{centre.title}</span>
        </p>
      )}

      <ul aria-label={nearLabel}>
        {near.map((stone) => {
          const toggle = stoneProps(stone.id, pick);
          return (
            <li
              key={stone.id}
              style={{ ...at(stone), maxWidth: `${labelWidth}%` }}
              className="absolute flex w-max -translate-1/2"
            >
              <Tooltip>
                <TooltipTrigger
                  render={toggle?.button ?? <Link href={hrefFor(stone.id)} />}
                  className={cn(
                    "flex min-w-0 items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-xs leading-4 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
                    pickedClass,
                  )}
                >
                  {toggle?.pressed && <CheckIcon aria-hidden="true" className="size-3 shrink-0" />}
                  <span className="truncate">{stone.title}</span>
                </TooltipTrigger>
                <TooltipContent>{stone.title}</TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ul>

      <ul aria-label="One step further">
        {far.map((stone) => {
          const toggle = stoneProps(stone.id, pick);
          return (
            <li key={stone.id} style={at(stone)} className="absolute -translate-1/2">
              <Tooltip>
                <TooltipTrigger
                  render={toggle?.button ?? <Link href={hrefFor(stone.id)} />}
                  aria-label={stone.title}
                  className="group/stone flex size-6 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  {/* Picked, the hollow stone fills and gains a ring. */}
                  <span
                    className={cn(
                      "size-2.5 rounded-full border-2 border-muted-foreground bg-background group-hover/stone:border-foreground",
                      toggle?.pressed && "border-foreground bg-foreground ring-2 ring-foreground ring-offset-2 ring-offset-background",
                    )}
                  />
                </TooltipTrigger>
                <TooltipContent>{stone.title}</TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
