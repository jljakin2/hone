"use client";

import { PlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { addTag, createTag, removeTag, type TagResult } from "@/lib/notes/actions";
import { tagNameMax } from "@/lib/notes/note-input";
import type { CountedTag, Tag } from "@/lib/notes/queries";

import { cn } from "@/lib/utils";

import { Picker } from "./picker";

const byName = (a: Tag, b: Tag) => a.name.localeCompare(b.name);

/**
 * The tags on this, as small chips on a quiet line, each opening its tag's
 * page. A chip comes off with its ×, shown when it is pointed at or focused,
 * or with Backspace. The + opens every tag the writer has, with how many
 * things carry each, a field to search them, and a row to create the name
 * typed. Each change shows at once and is saved behind it; one that fails
 * undoes only itself. `onChange` hears each change as it is made, and again,
 * turned round, if it fails.
 */
export function TagPicker({
  noteId,
  noteTags,
  allTags,
  onChange,
}: {
  noteId: string;
  noteTags: Tag[];
  allTags: CountedTag[];
  onChange?: (name: string, on: boolean) => void;
}) {
  const [tags, setTags] = useState(allTags);
  const [selected, setSelected] = useState(noteTags);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();
  const chips = useRef<HTMLUListElement>(null);
  const adder = useRef<HTMLButtonElement>(null);
  const errorId = useId();

  const typed = query.trim().replace(/\s+/g, " ");
  const has = (id: string) => selected.some((tag) => tag.id === id);
  const matching = typed ? tags.filter((tag) => tag.name.toLowerCase().includes(typed.toLowerCase())) : tags;
  const exists = tags.some((tag) => tag.name.toLowerCase() === typed.toLowerCase());
  const count = (id: string, by: number) =>
    setTags((current) => current.map((tag) => (tag.id === id ? { ...tag, count: Math.max(0, tag.count + by) } : tag)));

  function save(change: Promise<TagResult>, undo: () => void, then?: (result: TagResult) => void) {
    setError(undefined);
    startTransition(async () => {
      // A change that never reached the server (offline, a dropped connection) is said like any other that failed.
      const result = await change.catch((): TagResult => ({ error: "That didn't save. Try again." }));
      if (result.error) {
        undo();
        setError(result.error);
      } else {
        then?.(result);
      }
    });
  }

  function add(tag: Tag) {
    if (has(tag.id)) return;
    setSelected((current) => [...current, tag].sort(byName));
    count(tag.id, 1);
    onChange?.(tag.name, true);
    save(addTag(noteId, tag.id), () => {
      setSelected((current) => current.filter((one) => one.id !== tag.id));
      count(tag.id, -1);
      onChange?.(tag.name, false);
    });
  }

  function remove(tag: Tag) {
    setSelected((current) => current.filter((one) => one.id !== tag.id));
    count(tag.id, -1);
    onChange?.(tag.name, false);
    save(removeTag(noteId, tag.id), () => {
      setSelected((current) => (current.some((one) => one.id === tag.id) ? current : [...current, tag].sort(byName)));
      count(tag.id, 1);
      onChange?.(tag.name, true);
    });
  }

  function create(name: string) {
    onChange?.(name, true);
    save(
      createTag(noteId, name),
      () => onChange?.(name, false),
      ({ tag }) => {
        if (!tag) return;
        setTags((current) => (current.some((one) => one.id === tag.id) ? current : [...current, { ...tag, count: 1 }].sort(byName)));
        setSelected((current) => (current.some((one) => one.id === tag.id) ? current : [...current, tag].sort(byName)));
      },
    );
  }

  // The tags already on it come first, so taking one off is never a search.
  const onNote = matching.filter((tag) => has(tag.id));
  const others = matching.filter((tag) => !has(tag.id));
  const row = (tag: CountedTag) => (
    <CommandItem
      key={tag.id}
      value={tag.id}
      data-checked={has(tag.id)}
      onSelect={() => {
        if (has(tag.id)) remove(tag);
        else add(tag);
        setQuery("");
      }}
    >
      <span className="min-w-0 flex-1 truncate">{tag.name}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{tag.count.toLocaleString("en-GB")}</span>
    </CommandItem>
  );

  // A chip that goes hands the cursor to the one before it, or to the +.
  function removeFromChip(tag: Tag, at: number) {
    const links = chips.current?.querySelectorAll<HTMLElement>("[data-tag-link]");
    (links?.[at - 1] ?? (links && links.length > 1 ? links[at + 1] : null) ?? adder.current)?.focus();
    remove(tag);
  }

  return (
    <div className="flex flex-col gap-1">
      {/* On a phone the chips' rows stand a thumb apart (28px and 16px). */}
      <div className="flex flex-wrap items-center gap-1.5 max-md:gap-y-4">
        {selected.length > 0 && (
          <ul ref={chips} aria-label="Tags" className="contents">
            {selected.map((tag, at) => (
              <li key={tag.id} className="group/reveal relative flex max-w-full min-w-0 last:me-7.5 max-md:last:me-9.5">
                <Badge
                  variant="tag"
                  render={
                    <Link
                      data-tag-link=""
                      href={`/tags/${tag.id}`}
                      aria-keyshortcuts="Backspace"
                      onKeyDown={(event) => {
                        if (event.key !== "Backspace" && event.key !== "Delete") return;
                        event.preventDefault();
                        removeFromChip(tag, at);
                      }}
                    />
                  }
                >
                  <span className="truncate">{tag.name}</span>
                </Badge>
                {/* At the chip's corner, over none of its letters, so showing it moves nothing. A phone takes a tag off in the list, where a thumb fits. */}
                <Button
                  variant="chip"
                  size="icon-xs"
                  reveal
                  aria-label={`Remove ${tag.name}`}
                  onClick={() => removeFromChip(tag, at)}
                  className="absolute -end-1.5 -top-1.5 size-4 max-md:hidden"
                >
                  <XIcon aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Picker
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setQuery("");
          }}
          title="Tags"
          className="w-72"
          trigger={
            selected.length ? (
              // It takes no room of its own, in the room the last chip leaves for it: the two wrap together, and the + never starts a line alone.
              <AddButton ref={adder} aria-describedby={error ? errorId : undefined} className="-ms-7.5 max-md:-ms-9.5" />
            ) : (
              <Button ref={adder} variant="muted" size="xs" aria-describedby={error ? errorId : undefined} className="-mx-2 max-md:h-8">
                <PlusIcon data-icon="inline-start" aria-hidden="true" />
                Add tag
              </Button>
            )
          }
        >
          <Command shouldFilter={false} label="Tags" className="min-h-0 flex-1">
            <CommandInput value={query} onValueChange={setQuery} placeholder="Search or create a tag…" maxLength={tagNameMax} />
            <CommandList className="max-md:max-h-none max-md:flex-1">
              {!matching.length && !typed && <CommandEmpty>No tags yet. Type a name to create one.</CommandEmpty>}
              {onNote.length > 0 && <CommandGroup heading="On this">{onNote.map(row)}</CommandGroup>}
              {others.length > 0 && <CommandGroup heading={onNote.length ? "Your tags" : undefined}>{others.map(row)}</CommandGroup>}
              {typed && !exists && (
                <>
                  {matching.length > 0 && <CommandSeparator />}
                  <CommandGroup>
                    <CommandItem
                      value={`create:${typed}`}
                      onSelect={() => {
                        create(typed);
                        setQuery("");
                      }}
                    >
                      <PlusIcon aria-hidden="true" className="text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">Create “{typed}”</span>
                    </CommandItem>
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        </Picker>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function AddButton({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="muted" size="icon-xs" thumb aria-label="Add a tag" {...props} className={cn("relative max-md:size-8", className)} />
        }
      >
        <PlusIcon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent side="bottom">Add a tag</TooltipContent>
    </Tooltip>
  );
}
