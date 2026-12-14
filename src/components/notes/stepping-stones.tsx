"use client";

import Link from "next/link";
import { useId } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Point, Stones } from "@/lib/notes/stones";

const at = ({ x, y }: Point) => ({ left: `${x}%`, top: `${y}%` });

/**
 * The note in the middle, the notes linked to it around it, and their links
 * one step further. Nearer stones carry their titles; the far ones are small
 * hollow stones named on hover or focus. Each stone but the middle opens its
 * note. Size, outline and a dashed line tell the rings apart, not colour.
 */
export function SteppingStones({ stones }: { stones: Stones }) {
  const headingId = useId();
  const { centre, near, far, labelWidth, moreNear, moreFar } = stones;
  const position = new Map(near.map((stone) => [stone.id, stone]));
  const middle = { x: 50, y: 50 };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-sm font-medium">
        Stepping stones
      </h2>
      {near.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No stepping stones yet. Tie this note to another and they appear here.
        </p>
      ) : (
        <>
          <div role="group" aria-label="Map of nearby notes" className="relative mx-auto aspect-square w-full max-w-sm">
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

            <p
              style={{ ...at(middle), maxWidth: "36%" }}
              className="absolute w-max -translate-1/2 truncate rounded-full border-2 border-foreground bg-background px-2.5 py-0.5 text-xs leading-4 font-medium"
            >
              <span className="sr-only">This note: </span>
              <span>{centre.title}</span>
            </p>

            <ul aria-label="Linked to this note">
              {near.map((stone) => (
                <li
                  key={stone.id}
                  style={{ ...at(stone), maxWidth: `${labelWidth}%` }}
                  className="absolute flex w-max -translate-1/2"
                >
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Link
                          href={`/notes/${stone.id}`}
                          className="block min-w-0 truncate rounded-full border bg-background px-2.5 py-1 text-xs leading-4 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                        />
                      }
                    >
                      {stone.title}
                    </TooltipTrigger>
                    <TooltipContent>{stone.title}</TooltipContent>
                  </Tooltip>
                </li>
              ))}
            </ul>

            <ul aria-label="One step further">
              {far.map((stone) => (
                <li key={stone.id} style={at(stone)} className="absolute -translate-1/2">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Link
                          href={`/notes/${stone.id}`}
                          aria-label={stone.title}
                          className="group/stone flex size-6 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                        />
                      }
                    >
                      <span className="size-2.5 rounded-full border-2 border-muted-foreground bg-background group-hover/stone:border-foreground" />
                    </TooltipTrigger>
                    <TooltipContent>{stone.title}</TooltipContent>
                  </Tooltip>
                </li>
              ))}
            </ul>
          </div>
          {(moreNear > 0 || moreFar > 0) && (
            <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
              {moreNear > 0 && <span>+{moreNear} more linked {moreNear === 1 ? "note" : "notes"}</span>}
              {moreFar > 0 && <span>+{moreFar} more one step further</span>}
            </p>
          )}
        </>
      )}
    </section>
  );
}
