"use client";

import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Point, Stones } from "@/lib/notes/stones";
import { startPieceFromNotes } from "@/lib/pieces/actions";
import { cn } from "@/lib/utils";

// A picked stone has a heavy outline and a tick, not only a change of colour.
const pickedClass = "aria-pressed:border-2 aria-pressed:border-foreground aria-pressed:font-medium";

const at = ({ x, y }: Point) => ({ left: `${x}%`, top: `${y}%` });

const pickCount = 2;

type Picking = {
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

/**
 * The note in the middle, the notes linked to it around it, and their links
 * one step further. Nearer stones carry their titles; the far ones are small
 * hollow stones named on hover or focus. Each stone but the middle opens its
 * note. Size, outline and a dashed line tell the rings apart, not colour.
 *
 * The writer can also pick two stones, this note among them, and start a
 * piece from them. While picking, the stones are toggles instead of links.
 */
export function SteppingStones({ stones }: { stones: Stones }) {
  const headingId = useId();
  const statusId = useId();
  const { centre, near, far, labelWidth, moreNear, moreFar } = stones;
  const position = new Map(near.map((stone) => [stone.id, stone]));
  const middle = { x: 50, y: 50 };

  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [starting, startTransition] = useTransition();
  const pickButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (!picking && returnFocus.current) {
      returnFocus.current = false;
      pickButton.current?.focus();
    }
  }, [picking]);

  function stopPicking() {
    returnFocus.current = true;
    setPicking(false);
    setPicked([]);
    setError(undefined);
  }

  function start() {
    setError(undefined);
    startTransition(async () => {
      const result = await startPieceFromNotes(picked);
      if (result.error) setError(result.error);
    });
  }

  const pick: Picking | null = picking
    ? {
        picked,
        toggle: (id) =>
          setPicked((current) => (current.includes(id) ? current.filter((one) => one !== id) : [...current, id])),
      }
    : null;
  const centreStone = stoneProps(centre.id, pick);

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3"
      onKeyDown={(event) => {
        if (picking && event.key === "Escape") stopPicking();
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={headingId} className="text-sm font-medium">
          Stepping stones
        </h2>
        {near.length > 0 && !picking && (
          <Button ref={pickButton} variant="ghost" size="xs" onClick={() => setPicking(true)} className="text-muted-foreground">
            Pick two to start a piece
          </Button>
        )}
      </div>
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

            {centreStone ? (
              <Tooltip>
                <TooltipTrigger
                  render={centreStone.button}
                  aria-label={`This note: ${centre.title}`}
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
                <span className="sr-only">This note: </span>
                <span>{centre.title}</span>
              </p>
            )}

            <ul aria-label="Linked to this note">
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
                        render={toggle?.button ?? <Link href={`/notes/${stone.id}`} />}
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
                        render={toggle?.button ?? <Link href={`/notes/${stone.id}`} />}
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
          {picking && (
            <div className="flex flex-col gap-2 rounded-lg border px-3 py-2">
              <p id={statusId} aria-live="polite" className="text-xs text-muted-foreground">
                {picked.length} of {pickCount} picked
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  disabled={picked.length !== pickCount || starting}
                  aria-describedby={statusId}
                  onClick={start}
                >
                  Start a piece from these
                </Button>
                <Button size="sm" variant="ghost" onClick={stopPicking}>
                  Cancel
                </Button>
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          )}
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
