"use client";

import { useEffect, useId, useRef, useState } from "react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { saveBrainDump } from "@/lib/pieces/actions";
import { brainDumpMax } from "@/lib/pieces/piece-input";
import { saveBeforeLeaving } from "@/lib/save-before-leaving";

import { holdLeaving, persist } from "./attempt";
import { typingPause } from "./use-paragraph-save";

type Status = "idle" | "saving" | "retrying" | "saved" | "failed";

/** What the essay's menu says of the brain dump while its panel is closed: all saved, words still to save, or a save that is not going through. */
export type DumpState = "saved" | "unsaved" | "failing";

/**
 * The writer's brain dump for this piece: a long, messy text, pasted or typed,
 * kept exactly as it is. It opens from the essay's menu, beside any step,
 * without leaving it. Hone never changes it and makes nothing from it.
 *
 * It saves a moment after typing stops, when the field or the panel is left,
 * and before back or forward by key. One save is sent at a time; words typed
 * meanwhile follow it. A save that does not reach the server is sent again on
 * its own. Until the newest words land, closing the page asks first. Words
 * past the limit are kept in the field, never cut, and not saved until the
 * writer makes the text shorter.
 */
export function BrainDump({
  pieceId,
  text,
  open,
  onOpenChange,
  onState,
}: {
  pieceId: string;
  text: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Told whenever what the menu should say of it changes. */
  onState?: (state: DumpState) => void;
}) {
  const [value, setValue] = useState(text);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>();
  // Typed since the last save landed.
  const [unsaved, setUnsaved] = useState(false);
  const id = useId();
  const statusId = useId();
  const field = useRef<HTMLTextAreaElement>(null);

  const waiting = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sending = useRef<Promise<boolean> | null>(null);
  const retrying = useRef(false);
  const release = useRef<(() => void) | null>(null);

  async function sendAll(): Promise<boolean> {
    for (let next = waiting.current; next !== null; next = waiting.current) {
      // Too long: kept here, and sent once the writer makes it shorter.
      if (next.length > brainDumpMax) return false;
      const sent = next;
      waiting.current = null;
      setStatus("saving");
      const result = await persist(
        () => saveBrainDump(pieceId, sent),
        (now) => {
          retrying.current = now;
          setStatus(now ? "retrying" : "saving");
        },
      );
      if (result.error) {
        // The newest words wait for the next try.
        waiting.current ??= sent;
        setError(result.error);
        setStatus("failed");
        return false;
      }
    }
    release.current?.();
    release.current = null;
    setUnsaved(false);
    setStatus("saved");
    return true;
  }

  /** Sends what is waiting now: true once the newest words have landed. */
  function flush(): Promise<boolean> {
    clearTimeout(timer.current);
    if (waiting.current === null && !sending.current) return Promise.resolve(true);
    sending.current ??= sendAll().finally(() => (sending.current = null));
    return sending.current;
  }

  const flushNow = useRef(flush);
  useEffect(() => {
    flushNow.current = flush;
  });
  useEffect(() => {
    const stopSaving = saveBeforeLeaving(async () => {
      if (retrying.current) return false;
      await flushNow.current();
      return waiting.current === null;
    });
    return () => {
      stopSaving();
      void flushNow.current();
    };
  }, []);

  function change(next: string) {
    setValue(next);
    setError(undefined);
    setStatus("idle");
    setUnsaved(true);
    waiting.current = next;
    release.current ??= holdLeaving();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), typingPause);
  }

  const over = value.length - brainDumpMax;
  const failing = over > 0 || status === "retrying" || status === "failed";
  const state: DumpState = !unsaved ? "saved" : failing ? "failing" : "unsaved";
  const tell = useRef(onState);
  useEffect(() => {
    tell.current = onState;
  });
  useEffect(() => tell.current?.(state), [state]);

  return (
    <Sheet
      drawerOnPhone
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) void flush();
      }}
    >
      <SheetContent
        className="data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        // Back where the writer left off: the caret after the last word.
        initialFocus={() => {
          const end = field.current?.value.length ?? 0;
          field.current?.setSelectionRange(end, end);
          return field.current ?? true;
        }}
      >
        <SheetHeader>
          <SheetTitle>Brain dump</SheetTitle>
          <SheetDescription>Paste or type anything. It stays exactly as you leave it.</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-1 px-4 pb-4">
          <label htmlFor={id} className="sr-only">
            Brain dump
          </label>
          <Textarea
            ref={field}
            id={id}
            name="brain-dump"
            variant="panel"
            value={value}
            aria-describedby={statusId}
            onChange={(event) => change(event.target.value)}
            onBlur={() => void flush()}
          />
          <p id={statusId} aria-live="polite" className="text-xs text-muted-foreground text-pretty">
            {over > 0 ? (
              <span className="text-destructive">
                {over.toLocaleString("en")} characters over the {brainDumpMax.toLocaleString("en")} limit. Not saved until it is shorter.
              </span>
            ) : (
              <>
                {status === "saving" && "Saving…"}
                {status === "retrying" && "Not saved yet. Retrying."}
                {status === "saved" && "Saved"}
                {status === "failed" && <span className="text-destructive">{error}</span>}
              </>
            )}
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
