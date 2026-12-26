"use client";

import { ArrowDownIcon, ArrowUpIcon, PlusIcon, SearchIcon } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";

import { DeleteDialog } from "@/components/tags/delete-dialog";
import { MergeDialog, type Merging } from "@/components/tags/merge-dialog";
import { blockWidth, columnGap, columnsFor as columnsIn, longestOf, useRoom } from "@/components/tags/room";
import { NameField, NameNote } from "@/components/tags/name-field";
import { TagMenu } from "@/components/tags/tag-menu";
import { tagsWidthKey } from "@/components/tags/tags-skeleton";
import { offerUndo, tellKept } from "@/components/tags/undo";
import { items, number } from "@/components/tags/words";
import { Button } from "@/components/ui/button";
import { ListEmpty } from "@/components/shell/list-empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { parseTagName } from "@/lib/notes/note-input";
import { createTag, deleteTag, type KeptNote, mergeTags, renameTag, restoreTag, undoMerge } from "@/lib/tags/actions";
import { nameProblem } from "@/lib/tags/names";
import type { CountedTag } from "@/lib/tags/queries";

// The Tags page (decision 0044): every tag in one quiet list, with how many
// items carry it. A tag is renamed in its row, merged into another, deleted,
// or made new, from the row's menu or the keyboard. A merge and a delete can
// both be undone.

/** The list is sorted by clicking a column's heading; again turns it round. */
type Sort = { by: "name" | "items"; down: boolean };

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
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>({ by: "items", down: true });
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

  const typed = query.trim().toLowerCase();
  const turn = sort.down ? -1 : 1;
  const visible = shown
    .filter((tag) => !typed || tag.name.toLowerCase().includes(typed))
    .sort(sort.by === "name" ? (a, b) => turn * byName(a, b) : (a, b) => turn * (a.items - b.items) || byName(a, b));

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
      // By name, a screenful is known by its letters; by use, by where it stands in the count.
      range:
        sort.by === "name"
          ? [...new Set([tags[0], tags[tags.length - 1]].map((tag) => tag.name.slice(0, 1).toLocaleUpperCase()))].join(" to ")
          : `${number(from + 1)}–${number(from + tags.length)} of ${number(visible.length)}`,
    });
  }
  // The page's head is as wide as the whole list, so it stays put while a search narrows what is under it.
  const allColumns = columnsFor(shown.length);
  const headWidth = room ? blockWidth(room, allColumns) : undefined;
  // Kept for the skeleton, which is drawn before the tags are known (tags-skeleton.tsx).
  useEffect(() => {
    try {
      if (headWidth) localStorage.setItem(tagsWidthKey, String(headWidth));
    } catch {
      // A browser that keeps nothing draws the skeleton at one column's width.
    }
  }, [headWidth]);
  // What a search leaves stays in the list's own first columns, under the title, so typing moves nothing sideways.
  const listWidth = room && allColumns > 1 ? columns * room.column + (columns - 1) * columnGap : headWidth;

  const rowLinks = () => [...(list.current?.querySelectorAll<HTMLElement>("[data-tag] a") ?? [])];
  const rowLink = (id: string) => list.current?.querySelector<HTMLElement>(`[data-tag="${id}"] a`);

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
    setQuery("");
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

  function onRowKey(event: React.KeyboardEvent<HTMLElement>, tag: CountedTag) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const at = visible.findIndex((one) => one.id === tag.id);
    const go = (to: HTMLElement | null | undefined) => {
      event.preventDefault();
      to?.focus();
    };
    /** The row at the same height one column over, where the list runs in columns. */
    const across = (way: 1 | -1) => {
      const from = event.currentTarget.getBoundingClientRect();
      const beside = rowLinks()
        .map((link) => ({ link, box: link.getBoundingClientRect() }))
        .filter(({ box }) => way * (box.left - from.left) > 1)
        .sort((a, b) => way * (a.box.left - b.box.left) || Math.abs(a.box.top - from.top) - Math.abs(b.box.top - from.top));
      return beside[0]?.link;
    };
    switch (event.key) {
      case "ArrowDown":
        return go(visible[at + 1] && rowLink(visible[at + 1].id));
      case "ArrowUp":
        return go(visible[at - 1] && rowLink(visible[at - 1].id));
      case "ArrowRight":
        return go(across(1));
      case "ArrowLeft":
        return go(across(-1));
      case "Home":
        return go(visible[0] && rowLink(visible[0].id));
      case "End":
        return go(visible.at(-1) && rowLink(visible.at(-1)!.id));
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
  const heading = (by: Sort["by"], label: string) => (
    <SortButton
      label={label}
      down={sort.by === by ? sort.down : null}
      // Names start at A; counts start at the most used.
      onClick={() => setSort(sort.by === by ? { by, down: !sort.down } : { by, down: by === "items" })}
    />
  );

  const note = (id: string, save: string) => <NameNote id={problemId} problem={problem?.id === id ? problem.message : null} save={save} />;
  const rows = new Map(
    visible.map((tag) => [
      tag.id,
      <li key={tag.id} data-tag={tag.id} className="pb-px">
        <TagRow
          tag={tag}
          editing={editing?.id === tag.id ? editing.value : null}
          describedBy={problem?.id === tag.id ? problemId : undefined}
          note={note(tag.id, "Save")}
          onKeyDown={(event) => onRowKey(event, tag)}
          onSave={(name) => saveName(tag, name)}
          onCancel={() => stopEditing(tag.id)}
          onRename={() => rename(tag)}
          onMerge={() => startMerge(tag)}
          onDelete={() => setDeleting(tag)}
        />
      </li>,
    ]),
  );

  return (
    <div ref={frame} className="flex w-full flex-1 flex-col">
      {/* Until the room is measured the list has no shape to be drawn in. */}
      <div className={cn("mx-auto flex w-full flex-1 flex-col gap-6", !room && "invisible")} style={{ maxWidth: headWidth }}>
        {/* The title, the search and the headings stay while the list scrolls under them. */}
        <div className="sticky top-bar z-10 -mx-1 -mt-3 flex flex-col gap-3 bg-background px-1 pt-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="flex flex-1 items-baseline gap-2 text-xl font-semibold tracking-tight text-balance">
              Tags
              {shown.length > 0 && (
                <span className="text-sm font-normal tracking-normal text-muted-foreground tabular-nums">
                  {typed ? `${number(visible.length)} of ${number(shown.length)}` : number(shown.length)}
                  <span className="sr-only">{typed ? " match" : " in all"}</span>
                </span>
              )}
            </h1>
            {shown.length > 0 && (
              <InputGroup className="max-md:order-last md:w-64">
                <InputGroupAddon>
                  <SearchIcon aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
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
            )}
            <Button ref={newButton} size="sm" onClick={addNew}>
              <PlusIcon data-icon="inline-start" aria-hidden="true" />
              New tag
            </Button>
          </div>

          {problem && problem.id === null && (
            <p role="alert" className="text-sm text-pretty text-destructive">
              {problem.message}
            </p>
          )}

          {(visible.length > 0 || adding) && (
            // The rule is as wide as the columns under it.
            <div
              className="grid w-full border-b"
              style={{ maxWidth: listWidth, columnGap, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: columns }, (_, column) => (
                <div
                  key={column}
                  // One heading is enough for a screen reader and for Tab; the others are for the eye.
                  aria-hidden={column > 0}
                  inert={column > 0}
                  className="flex items-center justify-between pb-1 ps-1 md:pe-1"
                >
                  {heading("name", "Tag")}
                  {/* On a phone a row ends with its menu, so the count sits a menu's width in. */}
                  <span className="max-md:me-11.5">{heading("items", "Items")}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <p role="status" className="sr-only">
          {typed ? `${number(visible.length)} of ${number(shown.length)} tags match.` : ""}
        </p>

        {shown.length === 0 && !adding ? (
          // New tag is the button beside the title, a line above: it is not said twice.
          <ListEmpty className="-mt-5">Tags group what you collect, across sources and kinds.</ListEmpty>
        ) : (
          <div ref={list} className="-mt-5 flex w-full flex-col" style={{ maxWidth: listWidth }}>
            {adding && (
              <div
                className="relative flex min-h-11 items-center gap-2 ps-3 pe-1.5 md:min-h-9 md:pe-3"
                style={{ maxWidth: room && allColumns > 1 ? room.column : undefined }}
              >
                <NameField
                  label="Name the new tag"
                  placeholder="Tag name"
                  save="Create"
                  value={editing.value}
                  describedBy={problem?.id === newRow ? problemId : undefined}
                  onSave={saveNew}
                  onCancel={() => stopEditing(newRow)}
                />
                {note(newRow, "Create")}
              </div>
            )}

            {visible.length > 0
              ? screens.map((screen, at) => (
                  <div key={screen.tags[0].id} className="flex flex-col">
                    {at > 0 && (
                      <p aria-hidden="true" className="mt-3 border-t px-3 pt-3 pb-1 text-xs text-muted-foreground tabular-nums">
                        {screen.range}
                      </p>
                    )}
                    <ul
                      aria-label={screens.length > 1 ? `Tags ${screen.range}` : "Tags"}
                      // Down each column, then across to the next.
                      className="grid grid-flow-col"
                      style={{
                        columnGap,
                        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                        gridTemplateRows: `repeat(${screen.rows}, auto)`,
                      }}
                    >
                      {screen.tags.map((tag) => rows.get(tag.id))}
                    </ul>
                  </div>
                ))
              : !adding && (
                  <div className="flex flex-col items-start gap-2 px-3 py-8">
                    <p className="text-sm text-pretty text-muted-foreground wrap-anywhere">No tag matches “{query.trim()}”.</p>
                    {parseTagName(query) && (
                      <Button variant="outline" size="sm" onClick={() => saveNew(query)}>
                        <PlusIcon data-icon="inline-start" aria-hidden="true" />
                        <span className="max-w-60 truncate">Create “{parseTagName(query)}”</span>
                      </Button>
                    )}
                  </div>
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
    </div>
  );
}

/** A column's heading, which sorts by it. `down` is its direction when the list is sorted by it. */
function SortButton({ label, down, onClick }: { label: string; down: boolean | null; onClick: () => void }) {
  const Arrow = down ? ArrowDownIcon : ArrowUpIcon;
  return (
    <Button
      variant="muted"
      size="xs"
      aria-label={`Sort by ${label.toLowerCase()}${down === null ? "" : down ? ", descending now" : ", ascending now"}`}
      aria-pressed={down !== null}
      onClick={onClick}
    >
      {label}
      {down !== null && <Arrow data-icon="inline-end" aria-hidden="true" />}
    </Button>
  );
}

/**
 * One tag: its name opens what carries it, and its menu shows when the row is
 * pointed at or holds the cursor. Renamed, the name becomes a field where it
 * stood and the rest of the row stays.
 */
function TagRow({
  tag,
  editing,
  describedBy,
  note,
  onKeyDown,
  onSave,
  onCancel,
  onRename,
  onMerge,
  onDelete,
}: {
  tag: CountedTag;
  /** What is in the field while the name is being changed, else null. */
  editing: string | null;
  describedBy: string | undefined;
  /** What shows under the row while its name is being changed. */
  note: React.ReactNode;
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
  onSave: (name: string) => void;
  onCancel: () => void;
  onRename: () => void;
  onMerge: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="group/row relative flex min-h-11 items-center gap-2 rounded-md ps-3 pe-1.5 hover:bg-accent has-[[aria-expanded=true]]:bg-accent has-[a:focus-visible]:bg-accent has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50 has-[form]:bg-transparent md:min-h-9 md:pe-3">
      {editing === null ? (
        <>
          {/* The link covers the whole row, under its menu. */}
          <Link
            href={`/tags/${tag.id}`}
            title={tag.name}
            onKeyDown={onKeyDown}
            className="min-w-0 flex-1 truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-md"
          >
            {tag.name}
          </Link>
          <div className="relative flex shrink-0 items-center transition-opacity duration-100 max-md:order-last md:opacity-0 md:group-focus-within/row:opacity-100 md:group-hover/row:opacity-100 md:group-has-[[aria-expanded=true]]/row:opacity-100">
            <TagMenu name={tag.name} onRename={onRename} onMerge={onMerge} onDelete={onDelete} />
          </div>
        </>
      ) : (
        <>
          <NameField label={`Rename ${tag.name}`} save="Save" value={editing} describedBy={describedBy} onSave={onSave} onCancel={onCancel} />
          {note}
        </>
      )}
      <span className="w-10 shrink-0 text-end text-sm text-muted-foreground tabular-nums max-md:group-has-[form]/row:hidden">
        {number(tag.items)}
        <span className="sr-only"> {tag.items === 1 ? "item" : "items"}</span>
      </span>
    </div>
  );
}
