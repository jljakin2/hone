"use client";

import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

export type PickedTag = { id: string; name: string };

/**
 * A row's tags, from its menu: every tag the writer has, the row's own ticked.
 * Choosing one adds it, or takes it off; typing narrows them, and a name that
 * is not there yet can be made. It stays open for the next one.
 */
export function TagDialog({
  title,
  tags,
  on,
  removes = false,
  loading = false,
  onToggle,
  onCreate,
  onClose,
  onClosed,
}: {
  /** It has gone from the screen: the cursor can be put back. */
  onClosed: () => void;
  /** The row's title, or null while no row asks. */
  title: string | null;
  tags: PickedTag[];
  /** The ids of the tags the row has. */
  on: ReadonlySet<string>;
  /** Only takes tags off: `tags` are those there to take, and none can be made. */
  removes?: boolean;
  /** The tags are still being read. */
  loading?: boolean;
  onToggle: (tag: PickedTag, add: boolean) => void;
  onCreate: (name: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const name = text.trim();
  const known = tags.some((tag) => tag.name.toLowerCase() === name.toLowerCase());
  const ask = removes ? `Remove a tag from ${title ?? "this"}` : `Add a tag to ${title ?? "this"}`;
  return (
    <CommandDialog
      open={title !== null}
      onOpenChange={(open) => !open && onClose()}
      onOpenChangeComplete={(open) => {
        if (open) return;
        setText("");
        onClosed();
      }}
      title={`Tags on ${title ?? "this"}`}
      description={removes ? "Choose a tag to take it off." : "Choose a tag to add it or take it off."}
      className="sm:max-w-md"
    >
      <Command loop>
        <CommandInput value={text} onValueChange={setText} placeholder={removes ? "Remove a tag" : "Add a tag"} aria-label={ask} />
        <CommandList className="max-h-[min(20rem,50dvh)]">
          <CommandEmpty>{loading ? "Reading the tags…" : removes && !tags.length ? "No tags to remove." : "No tag by that name."}</CommandEmpty>
          <CommandGroup heading={title ?? undefined}>
            {tags.map((tag) => (
              <CommandItem key={tag.id} value={tag.name} data-checked={on.has(tag.id)} onSelect={() => onToggle(tag, !on.has(tag.id))}>
                <span className="truncate">{tag.name}</span>
              </CommandItem>
            ))}
            {name && !known && !removes && !loading && (
              <CommandItem
                value={`${name} create`}
                onSelect={() => {
                  onCreate(name);
                  setText("");
                }}
              >
                <PlusIcon aria-hidden="true" strokeWidth={1.5} />
                <span className="truncate">Create “{name}”</span>
              </CommandItem>
            )}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
