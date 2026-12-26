"use client";

import { useId, useSyncExternalStore } from "react";

import { KeptAside } from "@/components/saving/kept-aside";
import { Label } from "@/components/ui/label";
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
 * The working claim, editable in place on every step. There is no save step:
 * every change is kept on this device at once and sent behind it, so a claim
 * typed offline or just before leaving is never lost. If the claim changed
 * somewhere else meanwhile, that one is shown and this device's waits beside it.
 */
export function ClaimField({ pieceId, claim, autoFocus }: { pieceId: string; claim: string; autoFocus?: boolean }) {
  const kept = useKept(claimStore, pieceId, { claim }, claimPause);
  const id = useId();
  const statusId = useId();
  // Until the page is interactive an edit could not be saved, and the page
  // coming to life would undo or mangle it, so the claim cannot be changed yet.
  const interactive = useSyncExternalStore(subscribeToNothing, onClient, onServer);

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id}>
          <span className="text-xs text-muted-foreground">Claim</span>
        </Label>
        {/* Saving is said in one place for the whole app; only what needs the writer here is said here. */}
        <p id={statusId} role="alert" className="text-xs text-destructive text-pretty empty:hidden">
          {kept.refusal}
        </p>
      </div>
      <Textarea
        id={id}
        name="claim"
        rows={1}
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
        className={claimFieldClass}
      />
      {kept.aside.map((words, i) => (
        <KeptAside key={i} what="The claim" onUse={() => kept.takeAside(words)} onDrop={() => kept.dropAside(words)}>
          {words.claim}
        </KeptAside>
      ))}
    </div>
  );
}
