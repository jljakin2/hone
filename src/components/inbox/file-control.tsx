"use client";

import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { kindLabels, kinds, type Kind } from "@/lib/notes/kinds";
import { titleMax } from "@/lib/notes/note-input";

/**
 * Filing a capture, the one moment the inbox asks for structure: pick a kind
 * and it is filed, there and then, with the server catching up behind. The
 * title is the writer's first line unless they type another. A capture with
 * no words asks for a title in place, and Enter there files it with the kind
 * already picked.
 */
export function FileControl({
  offered,
  onFile,
}: {
  /** The title it gets unless the writer types one: its own, or else its first line. */
  offered: string;
  onFile: (kind: Kind, title: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [needsTitle, setNeedsTitle] = useState(false);
  // The kind picked before a title was asked for, so Enter in the title files it.
  const [chosen, setChosen] = useState<Kind | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const kindsRef = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const errorId = useId();

  const file = (kind: Kind) => {
    if (!title.trim() && !offered) {
      setChosen(kind);
      setNeedsTitle(true);
      titleRef.current?.focus();
      return;
    }
    onFile(kind, title);
  };

  return (
    <div className="flex flex-col gap-2 border-t pt-3">
      <Input
        ref={titleRef}
        aria-label="Title"
        value={title}
        onChange={(event) => {
          setTitle(event.target.value);
          setNeedsTitle(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (chosen) file(chosen);
          else kindsRef.current?.querySelector("button")?.focus();
        }}
        placeholder={offered || "Title"}
        maxLength={titleMax}
        aria-invalid={needsTitle || undefined}
        aria-describedby={needsTitle ? errorId : undefined}
        className="h-7"
      />
      <div className="flex flex-wrap items-center gap-1">
        <span id={labelId} className="me-1 text-xs text-muted-foreground">
          File as
        </span>
        <div ref={kindsRef} role="group" aria-labelledby={labelId} className="flex flex-wrap gap-1">
          {kinds.map((kind) => (
            <Button key={kind} type="button" size="xs" variant="outline" onClick={() => file(kind)}>
              {kindLabels[kind]}
            </Button>
          ))}
        </div>
      </div>
      {needsTitle && (
        <p id={errorId} role="alert" className="text-xs text-destructive text-pretty">
          Give it a title.
        </p>
      )}
    </div>
  );
}
