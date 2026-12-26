"use client";

import { cn } from "@/lib/utils";
import { useId, useRef, useSyncExternalStore } from "react";

import { KeptAside } from "@/components/saving/kept-aside";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { brainDumpMax } from "@/lib/pieces/piece-input";
import { useKept } from "@/lib/use-kept";

import { typingPause } from "./paragraph-editor";
import { dumpStore } from "./piece-store";

/**
 * The writer's brain dump for this piece: a long, messy text, pasted or typed,
 * kept exactly as it is. It opens beside any step without leaving it. Hone
 * never changes it and makes nothing from it.
 *
 * Every change is kept on this device at once and sent a moment after typing
 * stops, so nothing typed offline or just before leaving is lost. Words past
 * the limit stay in the field, never cut, and the server takes them once the
 * writer makes the text shorter.
 */
export function BrainDump({ pieceId, text }: { pieceId: string; text: string }) {
  const kept = useKept(dumpStore, pieceId, { text }, typingPause);
  const value = kept.value.text;
  const id = useId();
  const statusId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const waiting = useSyncExternalStore(dumpStore.onRetrying, () => dumpStore.isRetrying(pieceId) || dumpStore.isUnkept(pieceId), () => false);

  const over = value.length - brainDumpMax;
  const failing = over > 0 || waiting || Boolean(kept.refusal);

  return (
    <Sheet onOpenChange={(open) => !open && kept.flush()}>
      <SheetTrigger render={<Button variant="muted" size="xs" />}>
        Brain dump
        {failing && (
          <>
            <span aria-hidden="true" className={cn("size-1.5 rounded-full", over > 0 || kept.refusal ? "bg-destructive" : "bg-muted-foreground")} />
            <span className="sr-only">(not saved yet)</span>
          </>
        )}
      </SheetTrigger>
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
