"use client";

import { cn } from "cn";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { parseTagName, tagNameMax } from "@/lib/notes/note-input";

/**
 * A tag's name being typed where the name was. Enter saves and Esc cancels;
 * leaving the field saves a new name and cancels an unchanged one. A phone,
 * with no Esc, gets the two buttons. `inRow` is for a list: the row is the
 * box, the name stays where it was, and the two keys are named quietly at the
 * row's end.
 */
export function NameField({
  label,
  placeholder,
  value,
  save,
  describedBy,
  inRow = false,
  onSave,
  onCancel,
}: {
  inRow?: boolean;
  label: string;
  placeholder?: string;
  value: string;
  save: string;
  /** The id of what went wrong, when something did. */
  describedBy?: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [length, setLength] = useState(value.length || (placeholder?.length ?? 0));
  const since = useRef(0);

  useEffect(() => {
    since.current = performance.now();
    field.current?.focus();
    field.current?.select();
  }, []);

  return (
    <form
      // Set back by the field's own padding and border, so the name does not move when it becomes a field. In a row it takes the row's type; a phone's is large enough that the page does not zoom.
      className={cn("flex min-w-0 flex-1 items-center gap-2", inRow ? "-ms-px text-body font-medium md:text-ui" : "-ms-2.75")}
      onSubmit={(event) => {
        event.preventDefault();
        onSave(field.current?.value ?? "");
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onCancel();
      }}
      onBlur={(event) => {
        // Still in the row: on Save or Cancel.
        if (event.currentTarget.contains(event.relatedTarget)) return;
        // A menu or a sheet still closing takes the cursor for a moment: take it back.
        if (performance.now() - since.current < 400 && document.hasFocus()) {
          requestAnimationFrame(() => field.current?.focus());
          return;
        }
        const typed = field.current?.value ?? "";
        if (parseTagName(typed) && typed.trim() !== value) onSave(typed);
        else onCancel();
      }}
    >
      <Input
        ref={field}
        aria-label={label}
        placeholder={placeholder}
        defaultValue={value}
        maxLength={tagNameMax}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={describedBy ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => setLength(event.target.value.length || (placeholder?.length ?? 0))}
        variant={inRow ? "bare" : "default"}
        // As wide as what is typed, with room for the next few letters; in a row, as wide as the row has.
        style={inRow ? undefined : { width: `calc(${Math.max(length, 6) + 3}ch + 1.5rem)` }}
        className={inRow ? "min-w-0 flex-1" : "max-w-full min-w-0 shrink max-md:h-11 max-md:flex-1"}
      />
      {inRow && (
        <span aria-hidden="true" className="flex shrink-0 items-center gap-1 text-caption whitespace-nowrap text-muted-foreground max-md:hidden">
          <Kbd>↵</Kbd>
          {save}
          <Kbd className="ms-1">esc</Kbd>
        </span>
      )}
      <Button type="submit" size="sm" className="h-11 md:hidden">
        {save}
      </Button>
      <Button type="button" variant="ghost" size="sm" className="h-11 md:hidden" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}

/**
 * Under a row whose name is being typed, only when the name was refused: what
 * went wrong. It lies over the row below, so nothing moves when it shows.
 */
export function NameNote({ id, problem }: { id: string; problem: string | null }) {
  if (!problem) return null;
  return (
    <div className="pointer-events-none absolute inset-s-0 top-full z-5 mt-1 w-max max-w-full rounded-md bg-popover px-step-3 py-step-2 text-popover-foreground shadow-md ring-1 ring-foreground/10">
      <p id={id} role="alert" className="text-sm text-pretty text-destructive">
        {problem}
      </p>
    </div>
  );
}
