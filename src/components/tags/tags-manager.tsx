"use client";

import { EllipsisIcon, ListIcon, MergeIcon, PencilIcon, PlusIcon, SearchIcon, TagIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";

import { Keys, withMod } from "@/components/command-menu/keys";
import { MergeDialog, type Merging } from "@/components/tags/merge-dialog";
import { fileLine, items, number } from "@/components/tags/words";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { toast, Toaster } from "@/components/ui/toast";
import { parseTagName, tagNameMax } from "@/lib/notes/note-input";
import { createTag, deleteTag, mergeTags, renameTag, restoreTag } from "@/lib/tags/actions";
import type { CountedTag } from "@/lib/tags/queries";
import type { Json } from "@/lib/supabase/database.types";

// The Tags page (decision 0044): every tag in one quiet list, with how many
// items carry it. A tag is renamed in its row, merged into another, deleted
// with an undo, or made new, from the row, its menu or the keyboard.

const sorts = [
  { value: "used", label: "Most used" },
  { value: "name", label: "A to Z" },
  { value: "unused", label: "Never used first" },
] as const;
type Sort = (typeof sorts)[number]["value"];

/** How long the undo for a deleted tag is offered, as for a deleted primitive. */
const undoFor = 6000;

const needsName = `A tag needs a name of ${tagNameMax} characters or fewer.`;
const newRow = "new";

const byName = (a: CountedTag, b: CountedTag) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

type Change =
  | { type: "add"; tag: CountedTag }
  | { type: "rename"; id: string; name: string }
  | { type: "merge"; source: string; target: string; items: number }
  | { type: "delete"; id: string };

/** What the list shows while the server catches up with a change. */
function changed(tags: CountedTag[], change: Change): CountedTag[] {
  switch (change.type) {
    case "add":
      return tags.some((tag) => tag.id === change.tag.id) ? tags : [...tags, change.tag];
    case "rename":
      return tags.map((tag) => (tag.id === change.id ? { ...tag, name: change.name } : tag));
    case "merge":
      return tags
        .filter((tag) => tag.id !== change.source)
        .map((tag) => (tag.id === change.target ? { ...tag, items: change.items } : tag));
    case "delete":
      return tags.filter((tag) => tag.id !== change.id);
  }
}

export function TagsManager({ tags }: { tags: CountedTag[] }) {
  const [shown, apply] = useOptimistic(tags, changed);
  const [, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("used");
  // The row being renamed, or the new row, with what is typed in it.
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  // What went wrong, under the row it went wrong in, or above the list.
  const [problem, setProblem] = useState<{ id: string | null; message: string } | null>(null);
  const [merging, setMerging] = useState<Merging | null>(null);
  const [deleting, setDeleting] = useState<CountedTag | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  // The row to put the cursor on once the list has been drawn again.
  const focusNext = useRef<string | null>(null);
  // The undo on offer, for Mod-Z.
  const undoOffer = useRef<{ toastId: string; run: () => void } | null>(null);
  const searchId = useId();

  const typed = query.trim().toLowerCase();
  const visible = shown
    .filter((tag) => !typed || tag.name.toLowerCase().includes(typed))
    .sort(sort === "name" ? byName : (a, b) => (sort === "used" ? b.items - a.items : a.items - b.items) || byName(a, b));

  const rowLink = (id: string) => list.current?.querySelector<HTMLElement>(`[data-tag="${id}"] a`);

  useEffect(() => {
    if (!focusNext.current) return;
    const link = rowLink(focusNext.current);
    if (!link) return;
    focusNext.current = null;
    // After a menu or a dialog has handed the cursor back.
    const frame = requestAnimationFrame(() => link.focus());
    return () => cancelAnimationFrame(frame);
  });

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!undoOffer.current || event.key.toLowerCase() !== "z" || !withMod(event)) return;
      // In a field, Mod-Z undoes typing.
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]")) return;
      event.preventDefault();
      undoOffer.current.run();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function stopEditing(focus?: string) {
    setEditing(null);
    setProblem(null);
    if (focus) focusNext.current = focus;
  }

  function startMerge(source: CountedTag, target: CountedTag | null = null) {
    setEditing(null);
    setProblem(null);
    setMerging({ source, target });
  }

  function saveName(tag: CountedTag, raw: string) {
    const name = parseTagName(raw);
    if (!name) return setProblem({ id: tag.id, message: needsName });
    if (name === tag.name) return stopEditing(tag.id);
    // A name another tag has: the two become one, if the writer says so.
    const other = shown.find((one) => one.id !== tag.id && sameName(one.name, name));
    if (other) return startMerge(tag, other);

    stopEditing(tag.id);
    startTransition(async () => {
      apply({ type: "rename", id: tag.id, name });
      const result = await renameTag(tag.id, name);
      if ("taken" in result) startMerge(tag, shown.find((one) => one.id === result.taken.id) ?? { ...result.taken, items: 0, filePath: null, fileHasText: false });
      else if ("error" in result) {
        setEditing({ id: tag.id, value: raw });
        setProblem({ id: tag.id, message: result.error });
      }
    });
  }

  function saveNew(raw: string) {
    const name = parseTagName(raw);
    if (!name) return setProblem({ id: newRow, message: needsName });
    const taken = shown.find((one) => sameName(one.name, name));
    if (taken) return setProblem({ id: newRow, message: `“${taken.name}” is already a tag.` });

    setEditing(null);
    setProblem(null);
    setQuery("");
    startTransition(async () => {
      const result = await createTag(name);
      if ("error" in result) {
        setEditing({ id: newRow, value: raw });
        setProblem({ id: newRow, message: result.error });
      } else {
        // A tag on nothing sorts last under "Most used": the cursor goes to it, wherever it is.
        focusNext.current = result.tag.id;
      }
    });
  }

  function remove(tag: CountedTag) {
    setDeleting(null);
    setProblem(null);
    const at = visible.findIndex((one) => one.id === tag.id);
    focusNext.current = (visible[at + 1] ?? visible[at - 1])?.id ?? null;
    startTransition(async () => {
      apply({ type: "delete", id: tag.id });
      const result = await deleteTag(tag.id);
      if ("error" in result) setProblem({ id: null, message: result.error });
      else offerUndo(tag, result.snapshot);
    });
  }

  function merge(source: CountedTag, target: CountedTag, total: number) {
    setMerging(null);
    setProblem(null);
    focusNext.current = target.id;
    startTransition(async () => {
      apply({ type: "merge", source: source.id, target: target.id, items: total });
      const result = await mergeTags(source.id, target.id);
      if ("error" in result) return setProblem({ id: null, message: result.error });
      toast.add({
        title: `Merged “${source.name}” into “${target.name}”`,
        description: `“${target.name}” is on ${items(result.items)}.`,
        timeout: undoFor,
      });
    });
  }

  function offerUndo(tag: CountedTag, snapshot: Json) {
    const run = () => {
      toast.close(toastId);
      undoOffer.current = null;
      focusNext.current = tag.id;
      startTransition(async () => {
        apply({ type: "add", tag });
        const result = await restoreTag(snapshot);
        if (result.error) setProblem({ id: null, message: result.error });
      });
    };
    const toastId = toast.add({
      title: `Deleted “${tag.name}”`,
      description: tag.items ? `${items(tag.items)} lost it.` : undefined,
      timeout: undoFor,
      onClose: () => {
        if (undoOffer.current?.toastId === toastId) undoOffer.current = null;
      },
      actionProps: {
        onClick: run,
        children: (
          <>
            Undo
            <Keys keys="Mod-Z" joined className="max-md:hidden" />
          </>
        ),
      },
    });
    undoOffer.current = { toastId, run };
  }

  function onRowKey(event: React.KeyboardEvent, tag: CountedTag) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const at = visible.findIndex((one) => one.id === tag.id);
    const go = (to: CountedTag | undefined) => {
      event.preventDefault();
      if (to) rowLink(to.id)?.focus();
    };
    switch (event.key) {
      case "ArrowDown":
        return go(visible[at + 1]);
      case "ArrowUp":
        return go(visible[at - 1]);
      case "Home":
        return go(visible[0]);
      case "End":
        return go(visible.at(-1));
      case "e":
      case "F2":
        event.preventDefault();
        return setEditing({ id: tag.id, value: tag.name });
      case "m":
        event.preventDefault();
        return startMerge(tag);
      case "Backspace":
      case "Delete":
        event.preventDefault();
        return setDeleting(tag);
    }
  }

  const adding = editing?.id === newRow;

  return (
    <Toaster>
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="flex items-baseline gap-2 text-xl font-semibold tracking-tight text-balance">
            Tags
            {shown.length > 0 && (
              <span className="text-sm font-normal tracking-normal text-muted-foreground tabular-nums">
                {number(shown.length)}
                <span className="sr-only"> in all</span>
              </span>
            )}
          </h1>
          <Button
            size="sm"
            onClick={() => {
              setProblem(null);
              setEditing({ id: newRow, value: "" });
            }}
          >
            <PlusIcon data-icon="inline-start" aria-hidden="true" />
            New tag
          </Button>
        </div>

        {shown.length === 0 && !adding ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TagIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>No tags yet</EmptyTitle>
              <EmptyDescription>Tags come in with your vault. You can also make one here and put it on a primitive later.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" size="sm" onClick={() => setEditing({ id: newRow, value: "" })}>
                New tag
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <InputGroup className="min-w-48 flex-1">
                <InputGroupAddon>
                  <SearchIcon aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  ref={search}
                  id={searchId}
                  type="search"
                  aria-label="Search tags"
                  placeholder="Search tags"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && query) {
                      event.stopPropagation();
                      setQuery("");
                    }
                    // Down from the field goes into the list.
                    if (event.key === "ArrowDown" && visible[0]) {
                      event.preventDefault();
                      rowLink(visible[0].id)?.focus();
                    }
                  }}
                />
              </InputGroup>
              <div role="group" aria-label="Sort tags" className="flex gap-0.5 rounded-lg bg-muted p-0.5">
                {sorts.map(({ value, label }) => (
                  <Button key={value} variant="segment" size="sm" aria-pressed={sort === value} onClick={() => setSort(value)}>
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <p role="status" className="sr-only">
              {typed ? `${number(visible.length)} of ${number(shown.length)} tags match.` : ""}
            </p>
            {problem && problem.id === null && (
              <p role="alert" className="px-3 text-sm text-pretty text-destructive">
                {problem.message}
              </p>
            )}

            <div ref={list} className="flex flex-col">
              <div aria-hidden="true" className="flex items-center gap-2 border-b px-3 pb-2 text-xs text-muted-foreground">
                <span className="flex-1">Tag</span>
                {/* On a phone a row ends with its menu, so the count sits a menu's width in. */}
                <span className="max-md:me-11.5">Items</span>
              </div>

              {adding && (
                <NameForm
                  label="Name the new tag"
                  placeholder="Tag name"
                  save="Create"
                  value={editing.value}
                  problem={problem?.id === newRow ? problem.message : null}
                  onSave={saveNew}
                  onCancel={() => stopEditing()}
                />
              )}

              {visible.length > 0 ? (
                <ul aria-label="Tags" className="flex flex-col gap-px pt-1">
                  {visible.map((tag) => (
                    <li key={tag.id} data-tag={tag.id}>
                      {editing?.id === tag.id ? (
                        <NameForm
                          label={`Rename ${tag.name}`}
                          save="Save"
                          value={editing.value}
                          problem={problem?.id === tag.id ? problem.message : null}
                          onSave={(name) => saveName(tag, name)}
                          onCancel={() => stopEditing(tag.id)}
                        />
                      ) : (
                        <TagRow
                          tag={tag}
                          onKeyDown={(event) => onRowKey(event, tag)}
                          onRename={() => {
                            setProblem(null);
                            setEditing({ id: tag.id, value: tag.name });
                          }}
                          onMerge={() => startMerge(tag)}
                          onDelete={() => setDeleting(tag)}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                !adding && (
                  <div className="flex flex-col items-start gap-2 px-3 py-8">
                    <p className="text-sm text-pretty text-muted-foreground wrap-anywhere">No tag matches “{query.trim()}”.</p>
                    {parseTagName(query) && (
                      <Button variant="outline" size="sm" onClick={() => saveNew(query)}>
                        <PlusIcon data-icon="inline-start" aria-hidden="true" />
                        <span className="max-w-60 truncate">Create “{parseTagName(query)}”</span>
                      </Button>
                    )}
                  </div>
                )
              )}
            </div>
          </>
        )}
      </div>

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (open || !deleting) return;
          focusNext.current = deleting.id;
          setDeleting(null);
        }}
      >
        {deleting && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="wrap-anywhere">Delete “{deleting.name}”?</AlertDialogTitle>
              <AlertDialogDescription>
                {deleting.items === 0
                  ? "Nothing carries this tag."
                  : deleting.items === 1
                    ? "1 item loses this tag. The item itself stays."
                    : `${number(deleting.items)} items lose this tag. The items themselves stay.`}
                {fileLine(deleting) && <span className="mt-2 block wrap-anywhere">{fileLine(deleting)}</span>}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => remove(deleting)}>
                Delete tag
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>

      <MergeDialog
        merging={merging}
        tags={shown}
        onChoose={(target) => setMerging((now) => now && { ...now, target })}
        onClose={() => {
          if (merging) focusNext.current = merging.source.id;
          setMerging(null);
        }}
        onConfirm={merge}
      />
    </Toaster>
  );
}

/** One tag: its name opens what carries it; its actions show when the row is pointed at or holds the cursor. */
function TagRow({
  tag,
  onKeyDown,
  onRename,
  onMerge,
  onDelete,
}: {
  tag: CountedTag;
  onKeyDown: (event: React.KeyboardEvent) => void;
  onRename: () => void;
  onMerge: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="group/row relative flex min-h-11 items-center gap-2 rounded-md ps-3 pe-1.5 hover:bg-accent has-[[aria-expanded=true]]:bg-accent has-[a:focus-visible]:bg-accent has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50 md:min-h-9 md:pe-3">
      {/* The link covers the whole row, under its actions. */}
      <Link
        href={`/tags/${tag.id}`}
        onKeyDown={onKeyDown}
        className="min-w-0 flex-1 truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-md"
      >
        {tag.name}
      </Link>
      <div className="relative flex shrink-0 items-center gap-1 transition-opacity duration-100 max-md:order-last md:opacity-0 md:group-focus-within/row:opacity-100 md:group-hover/row:opacity-100 md:group-has-[[aria-expanded=true]]/row:opacity-100">
        <Button variant="ghost" size="icon-sm" aria-label={`Rename ${tag.name}`} className="max-md:hidden" onClick={onRename}>
          <PencilIcon aria-hidden="true" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${tag.name}`} className="max-md:size-11" />}
          >
            <EllipsisIcon aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuGroup>
              <DropdownMenuLinkItem render={<Link href={`/tags/${tag.id}`} />}>
                <ListIcon aria-hidden="true" strokeWidth={1.5} />
                Open
                <span className="ms-auto ps-4 text-xs text-muted-foreground tabular-nums">{items(tag.items)}</span>
              </DropdownMenuLinkItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={onRename}>
                <PencilIcon aria-hidden="true" strokeWidth={1.5} />
                Rename
                <Kbd className="ms-auto max-md:hidden">E</Kbd>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onMerge}>
                <MergeIcon aria-hidden="true" strokeWidth={1.5} />
                Merge into…
                <Kbd className="ms-auto max-md:hidden">M</Kbd>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                <Trash2Icon aria-hidden="true" strokeWidth={1.5} />
                Delete
                <Kbd className="ms-auto max-md:hidden">⌫</Kbd>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <span className="w-10 shrink-0 text-end text-sm text-muted-foreground tabular-nums">
        {number(tag.items)}
        <span className="sr-only"> {tag.items === 1 ? "item" : "items"}</span>
      </span>
    </div>
  );
}

/** A tag's name being typed, in the row's own place. Enter saves, Esc cancels, and leaving the row saves what is there. */
function NameForm({
  label,
  placeholder,
  save,
  value,
  problem,
  onSave,
  onCancel,
}: {
  label: string;
  placeholder?: string;
  save: string;
  value: string;
  problem: string | null;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const problemId = useId();

  useEffect(() => {
    // A frame on, so a menu that is closing has handed the cursor back first.
    const frame = requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <form
      className="flex flex-col"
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
        const typed = field.current?.value ?? "";
        // Leaving with a name saves it; leaving with nothing new is a cancel.
        if (parseTagName(typed) && typed.trim() !== value) onSave(typed);
        else onCancel();
      }}
    >
      <div className="flex min-h-11 items-center gap-2 ps-px pe-1.5 md:min-h-9">
        <Input
          ref={field}
          aria-label={label}
          placeholder={placeholder}
          defaultValue={value}
          maxLength={tagNameMax}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? problemId : undefined}
          className="flex-1 max-md:h-11"
        />
        <Button type="submit" size="sm" className="max-md:h-11">
          {save}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="max-md:h-11" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {problem && (
        <p id={problemId} role="alert" className="px-3 pt-1 pb-2 text-sm text-pretty text-destructive">
          {problem}
        </p>
      )}
    </form>
  );
}
