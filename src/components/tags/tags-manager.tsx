"use client";

import { MergeIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { cn } from "cn";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";

import { DeleteDialog } from "@/components/tags/delete-dialog";
import { MergeDialog, type Merging } from "@/components/tags/merge-dialog";
import { BarAction, ClearSearch, type ListChoice, ListControls, type ListQuery } from "@/components/shell/list-controls";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { Page } from "@/components/shell/page";
import { BarStatus } from "@/components/shell/bar-status";
import { linkActions, type MenuGroups } from "@/components/shell/menu";
import { type RowItem, Rows } from "@/components/shell/row";
import { rowSides } from "@/components/shell/sides";
import { TagMenuContext } from "@/components/tags/tag-pane";
import { deskClass, listPaneClass, unlinkedBody } from "@/components/library/unlinked-frame";
import { NameField, NameNote } from "@/components/tags/name-field";
import { offerUndo, tellKept } from "@/components/tags/undo";
import { items, number } from "@/components/tags/words";
import { inDirection } from "@/lib/list-query";
import { parseTagName } from "@/lib/notes/note-input";
import { forgetTag } from "@/lib/notes/tag-changes";
import { createTag, deleteTag, type KeptNote, mergeTags, renameTag, restoreTag, undoMerge } from "@/lib/tags/actions";
import { nameProblem } from "@/lib/tags/names";
import type { CountedTag } from "@/lib/tags/queries";

// The Tags page (decisions 0044, 0051 and 0060): every tag in one column of
// the shell's list, with how many items carry it, under a bar that holds its
// search, its order and New tag, and beside it what the picked tag is on. A tag
// is renamed in its row, merged into another, deleted, or made new, from the
// row's menu or the keyboard. A merge and a delete can both be undone.

/** The orders the bar offers. The most used come first until the writer says otherwise. */
const sorts: ListChoice = {
  key: "sort",
  label: "Sort",
  choices: [
    { value: "used", label: "Most used" },
    { value: "name", label: "Name" },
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

export function TagsManager({
  tags,
  children,
}: {
  tags: CountedTag[];
  /** What the picked tag is on. */
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // The tag the address names. In a narrow window and on a phone it takes the list's place.
  const picked = pathname.startsWith("/tags/") ? pathname.slice("/tags/".length).toLowerCase() : null;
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
  const list = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const newButton = useRef<HTMLButtonElement>(null);
  // The row to put the cursor on once the list has been drawn again.
  const focusNext = useRef<string | null>(null);
  const problemId = useId();

  const typed = (query.q ?? "").toLowerCase();
  const sort = query.sort ?? "used";
  const visible = inDirection(
    shown
      .filter((tag) => !typed || tag.name.toLowerCase().includes(typed))
      .sort(sort === "name" ? byName : (a, b) => b.items - a.items || byName(a, b)),
    query,
  );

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
    // Its name is changed in the list, which a narrow window has put away.
    if (list.current && !list.current.checkVisibility()) router.push("/tags");
    // Nor may a search leave it out.
    if (!visible.some((one) => one.id === tag.id)) setQuery((now) => ({ ...now, q: undefined }));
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
      forgetTag(tag);
      if (tag.id === picked) router.replace("/tags");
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
      forgetTag(source);
      if (source.id === picked) router.replace(`/tags/${target.id}`);
      const { undo: token } = result;
      if (!token) return;
      offerUndo({
        title: `Merged “${source.name}”`,
        description: `${items(result.items)} now carry “${target.name}”.`,
        undo: () => undo(() => undoMerge(token), source.id, target.name),
      });
    });
  }

  /** The keys a row takes besides the list's own: what its menu does. */
  function onRowKey(event: React.KeyboardEvent<HTMLElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const link = (event.target as Element).closest?.("a[data-row-link]");
    const id = link?.closest("[data-row]")?.getAttribute("data-row");
    const tag = visible.find((one) => one.id === id);
    if (!link || !tag) return;
    switch (event.key) {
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
            // Drawn afresh, and given the cursor, once the list it is in has come back.
            key={picked ?? "none"}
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

  const tagActions = (tag: CountedTag) => [
    { id: "rename", label: "Rename", icon: <PencilIcon aria-hidden="true" />, keys: "E", onSelect: () => rename(tag) },
    { id: "merge", label: "Merge into…", icon: <MergeIcon aria-hidden="true" />, keys: "M", onSelect: () => startMerge(tag) },
  ];
  /** The same menu for the tag at the head of the pane, where its keys do nothing. */
  const menuOf = (id: string): MenuGroups => {
    const tag = shown.find((one) => one.id === id);
    if (!tag) return [];
    return [
      tagActions(tag).map((action) => ({ ...action, keys: undefined })),
      linkActions(`/tags/${id}`),
      [{ id: "remove", label: "Delete", icon: <Trash2Icon aria-hidden="true" />, removes: true, onSelect: () => setDeleting(tag) }],
    ];
  };

  // Said in whichever of the list and the pane a narrow window shows.
  const wentWrong = problem?.id === null && (
    <p role="alert" className="pb-step-2 text-ui text-pretty text-destructive">
      {problem.message}
    </p>
  );

  return (
    <Page
      type="list"
      bar="canvas"
      className={unlinkedBody}
      title="Tags" icon="tag"
      headClassName={cn(picked && "max-lg:hidden")}
      count={shown.length > 0 ? number(shown.length) : undefined}
      list={
        <>
          <div className={cn("contents", picked && "max-lg:hidden")}>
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
          </div>
          {/* With the list put away its controls go too, and what the pane has to say is still said. */}
          {picked && (
            <div className="hidden max-lg:contents">
              <BarStatus />
            </div>
          )}
        </>
      }
    >
      <div className={deskClass}>
        <div className={cn(listPaneClass, picked && "max-lg:hidden")}>
          {wentWrong}

          {shown.length === 0 && !adding ? (
            <ListEmpty plant="sprig" action={<EmptyAction onClick={addNew}>New tag</EmptyAction>}>
              Tags group what you collect, across sources and kinds.
            </ListEmpty>
          ) : (
            <div ref={list} className="flex w-full flex-col" onKeyDown={onRowKey}>
              {adding && (
                <div className={cn("relative flex h-touch items-center gap-step-2 rounded-md bg-accent ring-2 ring-ring/60 ring-inset md:h-row", rowSides)}>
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
                  current={picked}
                  narrow
                  sections={[{ id: "tags", items: visible.map(row) }]}
                  onRemove={(item) => setDeleting(tagOf(item) ?? null)}
                  actions={(item) => {
                    const tag = tagOf(item);
                    return tag ? tagActions(tag) : [];
                  }}
                />
              ) : (
                !adding && (
                  <ListEmpty
                    action={
                      <>
                        <ClearSearch />
                        {parseTagName(query.q ?? "") && (
                          <EmptyAction onClick={() => saveNew(query.q ?? "")}>
                            <PlusIcon aria-hidden="true" />
                            <span className="max-w-60 truncate">Create “{parseTagName(query.q ?? "")}”</span>
                          </EmptyAction>
                        )}
                      </>
                    }
                  >
                    No tag matches “{query.q}”.
                  </ListEmpty>
                )
              )}
            </div>
          )}
        </div>
        <section aria-label="What it is on" className={cn("flex min-w-0 flex-1 flex-col", !picked && "max-lg:hidden")}>
          <div className="lg:hidden">{wentWrong}</div>
          <TagMenuContext value={menuOf}>{children}</TagMenuContext>
        </section>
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
