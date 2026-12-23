"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type PieceResult, saveClaim } from "@/lib/pieces/actions";
import { claimMax } from "@/lib/pieces/piece-input";
import { saveBeforeLeaving } from "@/lib/save-before-leaving";

import { persist } from "./attempt";

type Status = { saving?: boolean; retrying?: boolean; saved?: boolean; error?: string };

export const claimPlaceholder = "What does this atomic essay say? A first guess is enough.";

export const claimFieldClass =
  "min-h-0 resize-none rounded-none border-transparent px-0 py-1 text-xl leading-snug font-semibold tracking-tight shadow-none focus-visible:border-transparent focus-visible:ring-0 md:text-xl dark:bg-transparent";

const subscribeToNothing = () => () => {};
const onClient = () => true;
const onServer = () => false;

// The claim is one line of the writer's own words, however long.
export const oneLine = (value: string) => value.replace(/[\r\n]+/g, " ");

/**
 * The working claim, editable in place on every step. It saves when the writer
 * presses Enter or leaves the field, and says so. A save that does not reach
 * the server is sent again on its own, until the writer's next save takes its place.
 */
export function ClaimField({ pieceId, claim, autoFocus }: { pieceId: string; claim: string; autoFocus?: boolean }) {
  const [value, setValue] = useState(claim);
  const [status, setStatus] = useState<Status>({});
  // What the page showed can be older than a save that had not landed yet, so
  // only the writer's edits, and the last claim the server took, count.
  const edited = useRef(false);
  const confirmed = useRef<string>(undefined);
  const latest = useRef(0);
  const id = useId();
  const statusId = useId();
  // Until the page is interactive an edit could not be saved, and the page
  // coming to life would undo or mangle it, so the claim cannot be changed yet.
  const interactive = useSyncExternalStore(subscribeToNothing, onClient, onServer);

  // The newest save: true once it has landed, or if there was nothing to save.
  const saving = useRef(Promise.resolve(true));

  function save(): Promise<boolean> {
    const next = value.trim();
    if (!edited.current || next === confirmed.current) return saving.current;
    edited.current = false;
    const save = ++latest.current;
    const newest = () => save === latest.current;
    setStatus({ saving: true });
    saving.current = (async () => {
      // A newer save takes over: this one stops trying and says nothing more.
      const result = await persist(
        (): Promise<PieceResult> => (newest() ? saveClaim(pieceId, next) : Promise.resolve({})),
        (retrying) => newest() && setStatus(retrying ? { retrying } : { saving: true }),
      );
      if (!newest()) return true;
      if (result.error) {
        edited.current = true;
        setStatus({ error: result.error });
        return false;
      }
      confirmed.current = next;
      setStatus({ saved: true });
      return true;
    })();
    return saving.current;
  }

  // Back or forward by key leaves the field, which saves it, and waits for the save.
  const saveNow = useRef(save);
  useEffect(() => {
    saveNow.current = save;
  });
  useEffect(() => saveBeforeLeaving(() => saveNow.current()), []);

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id}>
          <span className="text-xs text-muted-foreground">Claim</span>
        </Label>
        <p id={statusId} aria-live="polite" className="text-xs text-muted-foreground text-pretty">
          {status.saving && "Saving…"}
          {status.retrying && "Not saved yet. Retrying."}
          {status.saved && "Saved"}
          {status.error && <span className="text-destructive">{status.error}</span>}
        </p>
      </div>
      <Textarea
        id={id}
        name="claim"
        rows={1}
        autoFocus={autoFocus}
        value={value}
        readOnly={!interactive}
        maxLength={claimMax}
        placeholder={claimPlaceholder}
        aria-describedby={statusId}
        onChange={(event) => {
          setValue(oneLine(event.target.value));
          edited.current = true;
          setStatus({});
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        onBlur={() => void save()}
        className={claimFieldClass}
      />
    </div>
  );
}
