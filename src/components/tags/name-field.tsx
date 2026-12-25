"use client";

import { cn } from "cn";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { parseTagName, tagNameMax } from "@/lib/notes/note-input";

/**
 * A tag's name being typed where the name was, in a field the size of the
 * name. Enter saves and Esc cancels; leaving the field saves a new name and
 * cancels an unchanged one. A phone, with no Esc, gets the two buttons; a
 * keyboard gets the keys in a `NameNote` under the row.
 */
export function NameField({
  label,
  placeholder,
  value,
  save,
  describedBy,
  onSave,
  onCancel,
}: {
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
      // The field's own padding and border, so the name does not move when it becomes a field.
      className="-ms-2.75 flex min-w-0 flex-1 items-center gap-2"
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
        // As wide as what is typed, with room for the next few letters.
        style={{ width: `calc(${Math.max(length, 6) + 3}ch + 1.5rem)` }}
        className="max-w-full min-w-0 shrink max-md:h-11 max-md:flex-1"
      />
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
 * Under a row whose name is being typed: what went wrong, if anything did, and
 * the two keys. It lies over the rows below, so nothing moves when it shows.
 */
export function NameNote({ id, problem, save }: { id: string; problem: string | null; save: string }) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-s-0 top-full z-5 mt-1 flex w-max max-w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-popover px-2.5 py-1.5 text-popover-foreground shadow-md ring-1 ring-foreground/10",
        !problem && "max-md:hidden",
      )}
    >
      {problem && (
        <p id={id} role="alert" className="text-sm text-pretty text-destructive">
          {problem}
        </p>
      )}
      <span aria-hidden="true" className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground max-md:hidden">
        <Kbd>↵</Kbd>
        {save}
        <Kbd className="ms-1.5">esc</Kbd>
        Cancel
      </span>
    </div>
  );
}
