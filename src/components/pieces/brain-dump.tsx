"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";

import { KeptAside } from "@/components/saving/kept-aside";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { brainDumpMax } from "@/lib/pieces/piece-input";
import { useKept } from "@/lib/use-kept";

import { typingPause } from "./paragraph-editor";
import { dumpStore } from "./piece-store";

/** What the essay's menu says of the brain dump while its panel is closed: all saved, words still to save, or a save that is not going through. */
export type DumpState = "saved" | "unsaved" | "failing";

/**
 * The writer's brain dump for this piece: a long, messy text, pasted or typed,
 * kept exactly as it is. It opens from the essay's menu, beside any step,
 * without leaving it. Hone never changes it and makes nothing from it.
 *
 * Every change is kept on this device at once and sent a moment after typing
 * stops, so nothing typed offline or just before leaving is lost. Words past
 * the limit stay in the field, never cut, and the server takes them once the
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
  const kept = useKept(dumpStore, pieceId, { text }, typingPause);
  const value = kept.value.text;
  const id = useId();
  const statusId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const waiting = useSyncExternalStore(dumpStore.onRetrying, () => dumpStore.isRetrying(pieceId) || dumpStore.isUnkept(pieceId), () => false);

  const over = value.length - brainDumpMax;
  // Words that cannot go as they are need the writer; words still on their way do not.
  const state: DumpState = over > 0 || kept.refusal ? "failing" : waiting ? "unsaved" : "saved";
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
        if (!next) kept.flush();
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
            onChange={(event) => kept.change({ text: event.target.value })}
            onBlur={kept.flush}
          />
          <p id={statusId} aria-live="polite" className="text-xs text-muted-foreground text-pretty">
            {over > 0 ? (
              <span className="text-destructive">
                {over.toLocaleString("en")} characters over the {brainDumpMax.toLocaleString("en")} limit. Not saved until it is shorter.
              </span>
            ) : (
              <span className="text-destructive">{kept.refusal}</span>
            )}
          </p>
          {kept.aside.map((words, i) => (
            <KeptAside key={i} what="The brain dump" onUse={() => kept.takeAside(words)} onDrop={() => kept.dropAside(words)}>
              {words.text}
            </KeptAside>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
