"use client";

import { MergeIcon, PencilIcon, PlusIcon, TagIcon } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";

import { DeleteDialog } from "@/components/tags/delete-dialog";
import { MergeDialog, type Merging } from "@/components/tags/merge-dialog";
import { BarAction, type ListChoice, ListControls, type ListQuery } from "@/components/shell/list-controls";
import { Page } from "@/components/shell/page";
import { type RowItem, Rows } from "@/components/shell/row";
import { columnGap, columnsFor as columnsIn, longestOf, useRoom } from "@/components/tags/room";
import { NameField, NameNote } from "@/components/tags/name-field";
import { offerUndo, tellKept } from "@/components/tags/undo";
import { items, number } from "@/components/tags/words";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { parseTagName } from "@/lib/notes/note-input";
import { createTag, deleteTag, type KeptNote, mergeTags, renameTag, restoreTag, undoMerge } from "@/lib/tags/actions";
import { nameProblem } from "@/lib/tags/names";
import type { CountedTag } from "@/lib/tags/queries";

// The Tags page (decisions 0044 and 0051): every tag in the shell's one list,
// with how many items carry it, under a bar that holds its search, its order
// and New tag. A tag is renamed in its row, merged into another, deleted, or
// made new, from the row's menu or the keyboard. A merge and a delete can both
// be undone.

/** The orders the bar offers. The most used come first until the writer says otherwise. */
const sorts: ListChoice = {
  key: "sort",
  label: "Sort",
  choices: [
    { value: "used", label: "Most used" },
    { value: "name", label: "Name" },
    { value: "unused", label: "Least used" },
  ],
};

const newRow = "new";

const byName = (a: CountedTag, b: CountedTag) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

type Change =
  | { type: "rename"; id: string; name: string }
  | { type: "merge"; source: string; target: string; items: number }
  | { type: "delete"; id: string };

/** What the list shows while the server catches up with a change. */
function changed(tags: CountedTag[], change: Change): CountedTag[] {
  switch (change.type) {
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
  // The search and the order, as the bar's controls keep them.
  const [query, setQuery] = useState<ListQuery>({});
  // The row being renamed, or the new row, with what is typed in it.
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  // What went wrong, under the row it went wrong in, or above the list.
  const [problem, setProblem] = useState<{ id: string | null; message: string } | null>(null);
  const [merging, setMerging] = useState<Merging | null>(null);
  const [deleting, setDeleting] = useState<CountedTag | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const newButton = useRef<HTMLButtonElement>(null);
  // The row to put the cursor on once the list has been drawn again.
  const focusNext = useRef<string | null>(null);
  const problemId = useId();

  const typed = (query.q ?? "").toLowerCase();
  const sort = query.sort ?? "used";
  const visible = shown
    .filter((tag) => !typed || tag.name.toLowerCase().includes(typed))
    .sort(sort === "name" ? byName : (a, b) => (sort === "used" ? b.items - a.items : a.items - b.items) || byName(a, b));

  const room = useRoom(frame, longestOf(shown.map((tag) => tag.name)));
  const columnsFor = (count: number) => columnsIn(room, count);
  const columns = columnsFor(visible.length);
  // Every tag in one long column where only one fits; else a screenful at a time.
  const perScreen = room && room.across > 1 ? room.across * room.down : Infinity;
  const screens: { tags: CountedTag[]; rows: number; range: string }[] = [];
  for (let from = 0; from < visible.length; from += perScreen) {
    const tags = visible.slice(from, from + perScreen);
    screens.push({
      tags,
      // The last screenful is spread over the same columns, so no column stands alone.
      rows: Math.ceil(tags.length / (from > 0 ? columns : columnsFor(tags.length))),
      // By name, a screenful is known by its letters; by use, by which way the counts run.
      range:
        sort === "name"
          ? [...new Set([tags[0], tags[tags.length - 1]].map((tag) => tag.name.slice(0, 1).toLocaleUpperCase()))].join(" to ")
          : sort === "used"
            ? "Used less"
            : "Used more",
    });
  }

  // What a search leaves stays in the list's own first columns, under the title, so a name and its count stay in one glance.
  const allColumns = columnsFor(shown.length);
  const listWidth = room && allColumns > columns ? columns * ((room.width + columnGap) / allColumns) - columnGap : undefined;

  const rowLinks = () => [...(list.current?.querySelectorAll<HTMLElement>("a[data-row-link]") ?? [])];
  const rowLink = (id: string) => list.current?.querySelector<HTMLElement>(`[data-row="${id}"] a[data-row-link]`);

  useEffect(() => {
    if (!focusNext.current) return;
    const link = rowLink(focusNext.current);
    if (!link) return;
    focusNext.current = null;
    // After a dialog has handed the cursor back.
    const frame = requestAnimationFrame(() => link.focus());
    return () => cancelAnimationFrame(frame);
  });

  function rename(tag: CountedTag) {
    setProblem(null);
    setEditing({ id: tag.id, value: tag.name });
  }

  function addNew() {
    setProblem(null);
    setEditing({ id: newRow, value: "" });
  }

  function stopEditing(id: string) {
    setEditing(null);
    setProblem(null);
    if (id === newRow) newButton.current?.focus();
    else focusNext.current = id;
  }

  function startMerge(source: CountedTag, target: CountedTag | null = null) {
    setEditing(null);
    setProblem(null);
    setMerging({ source, target, typed: target !== null });
  }

  function saveName(tag: CountedTag, raw: string) {
    const name = parseTagName(raw);
    if (!name) return setProblem({ id: tag.id, message: nameProblem(raw) ?? "" });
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
    if (!name) return setProblem({ id: newRow, message: nameProblem(raw) ?? "" });
    const taken = shown.find((one) => sameName(one.name, name));
    if (taken) return setProblem({ id: newRow, message: `“${taken.name}” is already a tag.` });

    setEditing(null);
    setProblem(null);
    setQuery((now) => ({ ...now, q: undefined }));
    startTransition(async () => {
      const result = await createTag(name);
      if ("error" in result) {
        setEditing({ id: newRow, value: raw });
        setProblem({ id: newRow, message: result.error });
      } else {
        // A tag on nothing sorts last by use: the cursor goes to it, wherever it is.
        focusNext.current = result.tag.id;
      }
    });
  }

  /** Runs an undo and says so if it did not work. */
  function undo(put: () => Promise<{ error?: string; kept?: KeptNote[] }>, focus: string, into?: string) {
    focusNext.current = focus;
    startTransition(async () => {
      const result = await put();
      if (result.error) setProblem({ id: null, message: result.error });
      else if (result.kept && into) tellKept(result.kept, into, (id) => router.push(`/notes/${id}`));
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
      if ("error" in result) return setProblem({ id: null, message: result.error });
      offerUndo({
        title: `Deleted “${tag.name}”`,
        description: tag.items ? `It came off ${items(tag.items)}.` : undefined,
        undo: () => undo(() => restoreTag(result.snapshot), tag.id),
      });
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
      const { undo: token } = result;
      if (!token) return;
      offerUndo({
        title: `Merged “${source.name}”`,
        description: `${items(result.items)} now carry “${target.name}”.`,
        undo: () => undo(() => undoMerge(token), source.id, target.name),
      });
    });
  }

  /** The keys a row takes besides the list's own: across the columns, and what its menu does. */
  function onRowKey(event: React.KeyboardEvent<HTMLElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const link = (event.target as Element).closest?.("a[data-row-link]");
    const id = link?.closest("[data-row]")?.getAttribute("data-row");
    const tag = visible.find((one) => one.id === id);
    if (!link || !tag) return;
    const go = (to: HTMLElement | null | undefined) => {
      event.preventDefault();
      to?.focus();
    };
    /** The row at the same height one column over, where the list runs in columns. */
    const across = (way: 1 | -1) => {
      const from = link.getBoundingClientRect();
      const beside = rowLinks()
        .map((link) => ({ link, box: link.getBoundingClientRect() }))
        .filter(({ box }) => way * (box.left - from.left) > 1)
        .sort((a, b) => way * (a.box.left - b.box.left) || Math.abs(a.box.top - from.top) - Math.abs(b.box.top - from.top));
      return beside[0]?.link;
    };
    switch (event.key) {
      case "ArrowRight":
        return go(across(1));
      case "ArrowLeft":
        return go(across(-1));
      case "e":
      case "F2":
        event.preventDefault();
        return rename(tag);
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
  const note = (id: string) => <NameNote id={problemId} problem={problem?.id === id ? problem.message : null} />;
  const tagOf = (item: RowItem) => visible.find((tag) => tag.id === item.id);
  const row = (tag: CountedTag): RowItem => ({
    id: tag.id,
    href: `/tags/${tag.id}`,
    title: tag.name,
    kind: "Tag",
    end: (
      <>
        {number(tag.items)}
        <span className="sr-only"> {tag.items === 1 ? "item" : "items"}</span>
      </>
    ),
    removable: true,
    replace:
      editing?.id === tag.id ? (
        <>
          <NameField
            inRow
            label={`Rename ${tag.name}`}
            save="Save"
            value={editing.value}
            describedBy={problem?.id === tag.id ? problemId : undefined}
            onSave={(name) => saveName(tag, name)}
            onCancel={() => stopEditing(tag.id)}
          />
          {note(tag.id)}
        </>
      ) : undefined,
  });

  return (
    <Page
      type="list"
      title="Tags"
      count={shown.length > 0 ? number(shown.length) : undefined}
      list={
        <ListControls
          path="/tags"
          query={query}
          onChange={setQuery}
          search={shown.length > 0 ? "Search tags" : undefined}
          sort={shown.length > 1 ? sorts : undefined}
          found={{ shown: visible.length, all: shown.length }}
        >
          <BarAction ref={newButton} label="New tag" icon={<PlusIcon aria-hidden="true" />} onClick={addNew} />
        </ListControls>
      }
    >
      {/* Until the room is measured the list has no shape to be drawn in. */}
      <div ref={frame} className={cn("flex w-full flex-1 flex-col", !room && "invisible")}>
        {problem && problem.id === null && (
          <p role="alert" className="pb-step-2 text-ui text-pretty text-destructive">
            {problem.message}
          </p>
        )}

        {shown.length === 0 && !adding ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TagIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>No tags yet</EmptyTitle>
              <EmptyDescription>
                Make one with New tag. Tags also come in with a vault: <Link href="/import">import your notes</Link>.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div ref={list} className="flex w-full flex-col" style={{ maxWidth: listWidth }} onKeyDown={onRowKey}>
            {adding && (
              <div className="relative -ms-step-2 flex h-touch items-center gap-step-2 rounded-md bg-accent ps-step-2 pe-step-2 ring-2 ring-ring/60 ring-inset md:h-row pointer-fine:-me-step-2">
                <NameField
                  inRow
                  label="Name the new tag"
                  placeholder="Tag name"
                  save="Create"
                  value={editing.value}
                  describedBy={problem?.id === newRow ? problemId : undefined}
                  onSave={saveNew}
                  onCancel={() => stopEditing(newRow)}
                />
                {note(newRow)}
              </div>
            )}

            {visible.length > 0 ? (
              <Rows
                label="Tags"
                now={0}
                columns={columns}
                sections={screens.map((screen, at) => ({
                  id: screen.tags[0].id,
                  // The first screenful needs no name; the ones after it say which tags they are.
                  label: at > 0 ? screen.range : undefined,
                  items: screen.tags.map(row),
                }))}
                onRemove={(item) => setDeleting(tagOf(item) ?? null)}
                actions={(item) => {
                  const tag = tagOf(item);
                  if (!tag) return [];
                  return [
                    { id: "rename", label: "Rename", icon: <PencilIcon aria-hidden="true" />, keys: "E", onSelect: () => rename(tag) },
                    { id: "merge", label: "Merge into…", icon: <MergeIcon aria-hidden="true" />, keys: "M", onSelect: () => startMerge(tag) },
                  ];
                }}
              />
            ) : (
              !adding && (
                <div className="flex flex-col items-start gap-step-2 py-step-6">
                  <p className="text-ui text-pretty text-muted-foreground wrap-anywhere">No tag matches “{query.q}”.</p>
                  {parseTagName(query.q ?? "") && (
                    <Button variant="outline" size="sm" onClick={() => saveNew(query.q ?? "")}>
                      <PlusIcon data-icon="inline-start" aria-hidden="true" />
                      <span className="max-w-60 truncate">Create “{parseTagName(query.q ?? "")}”</span>
                    </Button>
                  )}
                </div>
              )
            )}
          </div>
        )}
      </div>

      <DeleteDialog
        tag={deleting}
        onClose={() => {
          if (deleting) focusNext.current = deleting.id;
          setDeleting(null);
        }}
        onConfirm={remove}
      />

      <MergeDialog
        merging={merging}
        tags={shown}
        onChoose={(target) => setMerging((now) => now && { source: now.source, target })}
        onClose={() => {
          if (merging) focusNext.current = merging.source.id;
          setMerging(null);
        }}
        onConfirm={merge}
      />
    </Page>
  );
}
