"use client";

import { PlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState, useTransition } from "react";

import {
  Combobox,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { addTag, createTag, removeTag, type TagResult } from "@/lib/notes/actions";
import type { Tag } from "@/lib/notes/queries";

type Option = Tag & { create?: string };

const sameTag = (a: Option, b: Option) => a.id === b.id;

/**
 * The note's tags as chips, each opening its tag's page. The writer picks from the tags they already have,
 * or types a new name to make one. Each change is saved straight away.
 */
export function TagPicker({
  noteId,
  noteTags,
  allTags,
  labelledBy,
}: {
  noteId: string;
  noteTags: Tag[];
  allTags: Tag[];
  labelledBy: string;
}) {
  const [tags, setTags] = useState(allTags);
  const [selected, setSelected] = useState(noteTags);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();
  const anchor = useComboboxAnchor();
  const errorId = useId();

  const typed = query.trim();
  const exists = tags.some((tag) => tag.name.toLowerCase() === typed.toLowerCase());
  const options: Option[] =
    typed && !exists ? [...tags, { id: `create:${typed}`, name: `Create “${typed}”`, create: typed }] : tags;

  function save(change: Promise<TagResult>, undo?: () => void, then?: (result: TagResult) => void) {
    setError(undefined);
    startTransition(async () => {
      // A change that never reached the server (offline, a dropped connection) is said like any other that failed.
      const result = await change.catch((): TagResult => ({ error: "That tag didn't save. Try again." }));
      if (result.error) {
        undo?.();
        setError(result.error);
      } else {
        then?.(result);
      }
    });
  }

  // Each failed change undoes only itself, so other changes made while it was
  // saving stay as they are.
  function onValueChange(next: Option[], { reason }: { reason: string }) {
    // Base UI clears every value on Escape when the list is closed. Escape
    // means "close", so tags only come off with their own remove button.
    if (reason === "escape-key") return;

    const toCreate = next.find((option) => option.create);
    if (toCreate?.create) {
      const name = toCreate.create;
      setQuery("");
      save(createTag(noteId, name), undefined, ({ tag }) => {
        if (!tag) return;
        setTags((current) => (current.some((t) => t.id === tag.id) ? current : [...current, tag]));
        setSelected((current) => (current.some((t) => t.id === tag.id) ? current : [...current, tag]));
      });
      return;
    }

    const added = next.filter((option) => !selected.some((tag) => tag.id === option.id));
    const removed = selected.filter((tag) => !next.some((option) => option.id === tag.id));
    setSelected(next);
    setQuery("");
    for (const tag of added) {
      save(addTag(noteId, tag.id), () => setSelected((current) => current.filter((t) => t.id !== tag.id)));
    }
    for (const tag of removed) {
      const at = selected.indexOf(tag);
      save(removeTag(noteId, tag.id), () =>
        setSelected((current) => (current.some((t) => t.id === tag.id) ? current : current.toSpliced(at, 0, tag))),
      );
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Combobox
        items={options}
        multiple
        value={selected}
        onValueChange={onValueChange}
        inputValue={query}
        onInputValueChange={setQuery}
        isItemEqualToValue={sameTag}
        itemToStringLabel={(option: Option) => option.name}
      >
        <ComboboxChips ref={anchor} aria-label={selected.length ? "Tags on this" : undefined}>
          <ComboboxValue>
            {(value: Option[]) =>
              value.map((tag) => (
                <ComboboxChip key={tag.id} showRemove={false} aria-label={tag.name}>
                  <Link
                    href={`/tags/${tag.id}`}
                    // The chip takes Enter and Tab for itself, which would leave the link dead by keyboard.
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === "Tab") event.stopPropagation();
                    }}
                    className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {tag.name}
                  </Link>
                  <ComboboxChipRemove aria-label={`Remove ${tag.name}`}>
                    <XIcon className="size-3" />
                  </ComboboxChipRemove>
                </ComboboxChip>
              ))
            }
          </ComboboxValue>
          <ComboboxChipsInput
            aria-labelledby={labelledBy}
            aria-describedby={error ? errorId : undefined}
            placeholder={selected.length ? "" : "Add a tag"}
            className="h-5"
          />
        </ComboboxChips>
        <ComboboxContent anchor={anchor} searchPlaceholder="Add a tag">
          <ComboboxEmpty>No tags yet. Type a name to make one.</ComboboxEmpty>
          <ComboboxList>
            {(option: Option) => (
              <ComboboxItem key={option.id} value={option}>
                {option.create && <PlusIcon aria-hidden="true" className="text-muted-foreground" />}
                {option.name}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
