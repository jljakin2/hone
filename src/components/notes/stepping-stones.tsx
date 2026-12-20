"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import type { Stones } from "@/lib/notes/stones";
import { startPieceFromNotes } from "@/lib/pieces/actions";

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
export function SteppingStones({ stones }: { stones: Stones }) {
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
          <Button ref={pickButton} variant="muted" size="xs" onClick={() => setPicking(true)}>
            Pick two to start a piece
          </Button>
        )}
      </div>
      {near.length === 0 && essays.length === 0 ? (
        <p className="text-sm text-muted-foreground text-pretty">
          No stepping stones yet. Tie this note to another and they appear here.
        </p>
      ) : (
        <>
          <StoneMap
            stones={stones}
            label="Map of nearby notes"
            centreLabel="This note"
            nearLabel="Linked to this note"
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
          {(moreNear > 0 || moreFar > 0 || moreEssays > 0) && (
            <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground text-pretty">
              {moreNear > 0 && <span>+{moreNear} more linked {moreNear === 1 ? "note" : "notes"}</span>}
              {moreFar > 0 && <span>+{moreFar} more one step further</span>}
              {moreEssays > 0 && <span>+{moreEssays} more {moreEssays === 1 ? "essay" : "essays"}</span>}
            </p>
          )}
        </>
      )}
    </section>
  );
}
