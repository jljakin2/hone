"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { KindIcon } from "@/components/shell/icons";
import { Button } from "@/components/ui/button";
import type { Thing } from "@/lib/notes/kinds";
import type { Stones } from "@/lib/notes/stones";
import { startPieceFromNotes } from "@/lib/pieces/actions";
import { cn } from "@/lib/utils";

import { pickCount, type Picking, StoneMap } from "./stone-map";

/**
 * The local graph: this note in the middle, the notes linked to it around it
 * on solid lines, and their links one step further out on dashed ones. Every
 * stone carries its whole title; the far ones are small hollow stones with a
 * quieter label. Each stone but this note opens its note. Size, outline and
 * line tell them apart, not colour. Essays that use this note sit among the
 * linked notes as squared stones.
 *
 * The writer can also pick two stones, this note among them, and start a
 * piece from them. While picking, the stones are toggles instead of links.
 */
export function SteppingStones({
  stones,
  thing = "primitive",
  bare = false,
  piece = false,
}: {
  stones: Stones;
  thing?: Thing;
  /** Inside a section that has its own heading: the map alone, named for a screen reader only. */
  bare?: boolean;
  /** In the middle is an essay written in Hone, so there is no picking two to start another. */
  piece?: boolean;
}) {
  const headingId = useId();
  const statusId = useId();
  const { near, essays, moreNear, moreFar, moreEssays } = stones;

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
      try {
        const result = await startPieceFromNotes(picked);
        if (result.error) setError(result.error);
      } catch (error) {
        // The server's redirect to the new essay is Next.js's to follow; anything else never reached it.
        unstable_rethrow(error);
        setError("That didn't start. Try again.");
      }
    });
  }

  const pick: Picking | null = picking
    ? {
        picked,
        toggle: (id) =>
          setPicked((current) => (current.includes(id) ? current.filter((one) => one !== id) : [...current, id])),
      }
    : null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3"
      onKeyDown={(event) => {
        if (picking && event.key === "Escape") stopPicking();
      }}
    >
      <div className={bare ? "order-last flex" : "flex flex-wrap items-center justify-between gap-x-3 gap-y-1"}>
        <h2 id={headingId} className={bare ? "sr-only" : "flex items-center gap-step-2 text-sm font-medium"}>
          <KindIcon name="graph" />
          Stepping stones
        </h2>
        {near.length > 0 && !picking && !piece && (
          <Button ref={pickButton} variant="muted" size="xs" thumb onClick={() => setPicking(true)}
            // A thumb's height on a phone, without moving the lines around it.
            className={cn("relative", bare && "-ms-2")}
          >
            Pick two to start an atomic essay
          </Button>
        )}
      </div>
      {near.length === 0 && essays.length === 0 ? (
        <p className="text-sm text-muted-foreground text-pretty">
          No stepping stones yet. Tie this {thing} to another and they appear here.
        </p>
      ) : (
        <>
          <StoneMap
            stones={stones}
            label="Map of what is nearby"
            centreLabel={`This ${thing}`}
            nearLabel={piece ? "Linked to this atomic essay, or gathered for it" : `Linked to this ${thing}`}
            hrefFor={(id) => `/notes/${id}`}
            pick={pick}
          />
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
                  Start an atomic essay from these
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
          {(moreNear > 0 || moreFar > 0 || moreEssays > 0) && (
            <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground text-pretty">
              {moreNear > 0 && <span>+{moreNear} more linked</span>}
              {moreFar > 0 && <span>+{moreFar} more one step further</span>}
              {moreEssays > 0 && <span>+{moreEssays} more {moreEssays === 1 ? "atomic essay" : "atomic essays"}</span>}
            </p>
          )}
        </>
      )}
    </section>
  );
}
