"use client";

import { useId, useSyncExternalStore } from "react";

import { KeptAside } from "@/components/saving/kept-aside";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { claimMax } from "@/lib/pieces/piece-input";
import { useKept } from "@/lib/use-kept";

import { claimStore } from "./piece-store";

export const claimPlaceholder = "What does this atomic essay say? A first guess is enough.";

export const claimFieldClass =
  "min-h-0 resize-none rounded-none border-transparent px-0 py-1 text-xl leading-snug font-semibold tracking-tight shadow-none focus-visible:border-transparent focus-visible:ring-0 md:text-xl dark:bg-transparent";

const subscribeToNothing = () => () => {};
const onClient = () => true;
const onServer = () => false;

// The claim is one line of the writer's own words, however long.
export const oneLine = (value: string) => value.replace(/[\r\n]+/g, " ");

// The claim is sent this long after typing stops, and when the field is left. It is kept on this device at every key.
const claimPause = 1500;

/**
 * The working claim, at the head of the page on Ideas and on Write, where it is
 * the essay's own first line, and edited in place. The bar carries it on every
 * step. There is no save step: every change is kept on this device at once and
 * sent behind it, so a claim typed offline or just before leaving is never
 * lost. If the claim changed somewhere else meanwhile, that one is shown and
 * this device's waits beside it. The line under it is always there, so nothing
 * moves when a save is refused.
 */
export function ClaimField({ pieceId, claim, autoFocus }: { pieceId: string; claim: string; autoFocus?: boolean }) {
  const kept = useKept(claimStore, pieceId, { claim }, claimPause);
  const id = useId();
  const statusId = useId();
  // Until the page is interactive an edit could not be saved, and the page
  // coming to life would undo or mangle it, so the claim cannot be changed yet.
  const interactive = useSyncExternalStore(subscribeToNothing, onClient, onServer);

  return (
    <div className="flex flex-col">
      <Label htmlFor={id} className="sr-only">
        Claim
      </Label>
      <Textarea
        id={id}
        name="claim"
        rows={1}
        variant="claim"
        autoFocus={autoFocus}
        value={kept.value.claim}
        readOnly={!interactive}
        maxLength={claimMax}
        placeholder={claimPlaceholder}
        aria-describedby={statusId}
        onChange={(event) => kept.change({ claim: oneLine(event.target.value) })}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        onBlur={kept.flush}
      />
      {/* Saving is said in one place for the whole app; only what needs the writer here is said here. */}
      <p id={statusId} role="alert" className="h-4 truncate text-caption text-destructive text-pretty">
        {kept.refusal}
      </p>
      {kept.aside.map((words, i) => (
        <KeptAside key={i} what="The claim" onUse={() => kept.takeAside(words)} onDrop={() => kept.dropAside(words)}>
          {words.claim}
        </KeptAside>
      ))}
    </div>
  );
}

/** The claim's place while the essay loads: one line of its size, and the line under it. */
export function ClaimSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col">
      <div className="flex h-7 items-center md:h-8.5">
        <Skeleton className="h-5 w-2/3 md:h-6" />
      </div>
      <div className="h-4" />
    </div>
  );
}
