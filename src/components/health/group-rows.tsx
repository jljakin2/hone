"use client";

import { CircleCheckIcon, CircleDashedIcon, MergeIcon, PencilIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useId, useOptimistic, useState, useTransition } from "react";

import { useDeleteUndo } from "@/components/library/delete-undo";
import { type Deletes, NoteRows } from "@/components/library/note-rows";
import { showStatus } from "@/components/shell/bar-status";
import { setGone } from "@/components/shell/count";
import { DataTable } from "@/components/shell/data-table";
import { ListEmpty } from "@/components/shell/list-empty";
import { type RowAction, type RowItem, Rows, type RowSection } from "@/components/shell/row";
import { DeleteDialog } from "@/components/tags/delete-dialog";
import { MergeDialog, type Merging } from "@/components/tags/merge-dialog";
import { NameField, NameNote } from "@/components/tags/name-field";
import { offerUndo, tellKept } from "@/components/tags/undo";
import { items as itemsInWords } from "@/components/tags/words";
import { parseTagName } from "@/lib/notes/note-input";
import { forgetTag } from "@/lib/notes/tag-changes";
import { markPieceDone } from "@/lib/pieces/actions";
import { deleteTag, mergeTags, renameTag, restoreTag, undoMerge } from "@/lib/tags/actions";
import { nameProblem } from "@/lib/tags/names";
import type { CountedTag } from "@/lib/tags/queries";

type Heading = Pick<RowSection, "label" | "top">;

const failed = (message: string) => showStatus({ message, tone: "error" });
const saved = <T,>(action: Promise<T>) => action.catch(() => ({ error: "That didn't save. Try again." }));

const DeletesContext = createContext<Deletes | null>(null);

function useDeletes(): Deletes {
  const deletes = use(DeletesContext);
  if (!deletes) throw new Error("A Health list sits in HealthDeletes.");
  return deletes;
}

/** Round the Health pages: a note may be in several of their lists, so a delete takes it from them all, and one undo puts it back. */
export function HealthDeletes({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const remove = useDeleteUndo({
    hide: (ids) => setHidden((now) => new Set([...now, ...ids])),
    show: (ids) => setHidden((now) => new Set([...now].filter((id) => !ids.includes(id)))),
    settled: () => router.refresh(),
  });
  return <DeletesContext value={{ hidden, remove }}>{children}</DeletesContext>;
}

/** The library's rows of notes. `none` is said once all of them have been deleted here. */
export function HealthNoteRows({ none, ...rows }: React.ComponentProps<typeof NoteRows> & { none?: string }) {
  const deletes = useDeletes();
  return (
    <>
      <NoteRows {...rows} deletes={deletes} />
      {none && rows.sections.every((section) => section.items.every((item) => deletes.hidden.has(item.id))) && <ListEmpty>{none}</ListEmpty>}
    </>
  );
}

/** The tags on one thing only, with what the Tags page does to a tag: rename it, merge it into another, delete it. */
export function OnceTagRows({ label, heading, tags, on }: { label: string; heading?: Heading; tags: CountedTag[]; on: Record<string, string> }) {
  const router = useRouter();
  // Gone or renamed here, and not yet in what the server sent.
  const [shown, apply] = useOptimistic(tags, (all, { id, name }: { id: string; name?: string }) =>
    name === undefined ? all.filter((tag) => tag.id !== id) : all.map((tag) => (tag.id === id ? { ...tag, name } : tag)),
  );
  const [, startTransition] = useTransition();
  const [naming, setNaming] = useState<{ id: string; value: string; problem: string | null } | null>(null);
  const [merging, setMerging] = useState<Merging | null>(null);
  const [deleting, setDeleting] = useState<CountedTag | null>(null);
  const problemId = useId();
  const tagOf = (id: string) => shown.find((tag) => tag.id === id);

  /** Puts the name back in place of its field, and the cursor on its row. */
  function stopNaming(id: string) {
    setNaming(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row="${id}"] a[data-row-link]`)?.focus());
  }

  function rename(tag: CountedTag, raw: string) {
    const name = parseTagName(raw);
    if (!name) return setNaming({ id: tag.id, value: raw, problem: nameProblem(raw) });
    stopNaming(tag.id);
    if (name === tag.name) return;
    // A name another tag has: the two become one, if the writer says so.
    const other = shown.find((one) => one.id !== tag.id && one.name.toLowerCase() === name.toLowerCase());
    if (other) return setMerging({ source: tag, target: other, typed: true });
    startTransition(async () => {
      apply({ id: tag.id, name });
      const result = await saved(renameTag(tag.id, name));
      if ("taken" in result) setMerging({ source: tag, target: { ...result.taken, items: 0, filePath: null, fileHasText: false }, typed: true });
      else if ("error" in result) setNaming({ id: tag.id, value: raw, problem: result.error });
    });
  }

  function merge(source: CountedTag, target: CountedTag) {
    setMerging(null);
    startTransition(async () => {
      apply({ id: source.id });
      const result = await saved(mergeTags(source.id, target.id));
      if ("error" in result) return failed(result.error);
      forgetTag(source);
      const { undo } = result;
      if (!undo) return;
      offerUndo({
        title: `Merged “${source.name}”`,
        description: `${itemsInWords(result.items)} now carry “${target.name}”.`,
        undo: () =>
          startTransition(async () => {
            const put = await saved(undoMerge(undo));
            if (put.error) failed(put.error);
            else if ("kept" in put && put.kept) tellKept(put.kept, target.name, (id) => router.push(`/notes/${id}`));
          }),
      });
    });
  }

  function remove(tag: CountedTag) {
    setDeleting(null);
    startTransition(async () => {
      apply({ id: tag.id });
      const result = await saved(deleteTag(tag.id));
      if ("error" in result) return failed(result.error);
      forgetTag(tag);
      offerUndo({
        title: `Deleted “${tag.name}”`,
        description: `It came off ${itemsInWords(tag.items)}.`,
        undo: () =>
          startTransition(async () => {
            const put = await saved(restoreTag(result.snapshot));
            if (put.error) failed(put.error);
          }),
      });
    });
  }

  const once = shown.filter((tag) => tag.items === 1);
  const row = (tag: CountedTag): RowItem => ({
    id: tag.id,
    href: `/tags/${tag.id}`,
    title: tag.name,
    kind: "Tag",
    meta: on[tag.id] && `On “${on[tag.id]}”`,
    removable: true,
    replace:
      naming?.id === tag.id ? (
        <>
          <NameField
            inRow
            label={`Rename ${tag.name}`}
            save="Save"
            value={naming.value}
            describedBy={naming.problem ? problemId : undefined}
            onSave={(name) => rename(tag, name)}
            onCancel={() => stopNaming(tag.id)}
          />
          <NameNote id={problemId} problem={naming.problem} />
        </>
      ) : undefined,
  });

  const actions = (item: RowItem): RowAction[] => {
    const tag = tagOf(item.id);
    if (!tag) return [];
    return [
      { id: "rename", label: "Rename", icon: <PencilIcon aria-hidden="true" />, onSelect: () => setNaming({ id: tag.id, value: tag.name, problem: null }) },
      { id: "merge", label: "Merge into…", icon: <MergeIcon aria-hidden="true" />, onSelect: () => setMerging({ source: tag, target: null }) },
    ];
  };

  return (
    <>
      <Rows
        label={label}
        now={0}
        sections={once.length ? [{ id: "tags-used-once", ...heading, items: once.map(row) }] : []}
        onRemove={(item) => setDeleting(tagOf(item.id) ?? null)}
        actions={actions}
      />
      <DeleteDialog tag={deleting} onClose={() => setDeleting(null)} onConfirm={remove} />
      <MergeDialog
        merging={merging}
        tags={shown}
        onChoose={(target) => setMerging((now) => now && { source: now.source, target })}
        onClose={() => setMerging(null)}
        onConfirm={merge}
      />
    </>
  );
}

/** `done` is for an essay written in Hone, which is marked done or taken back up from its row. One kept as a note has none. */
export type EssayRow = RowItem & { done?: boolean };

/** Atomic essays, with what the Atomic Essays page does to one from its row. */
export function EssayRows({ label, heading, items, none }: { label: string; heading?: Heading; items: EssayRow[]; none?: string }) {
  const router = useRouter();
  const { hidden, remove } = useDeletes();
  const kept = items.filter((item) => !hidden.has(item.id));
  const gone = items.length - kept.length;
  useEffect(() => {
    setGone(gone);
    return () => setGone(0);
  }, [gone]);

  const actions = (item: RowItem): RowAction[] => {
    const done = items.find((one) => one.id === item.id)?.done;
    if (done === undefined) return [];
    return [
      {
        id: "done",
        label: done ? "Take back up" : "Mark as done",
        icon: done ? <CircleDashedIcon aria-hidden="true" /> : <CircleCheckIcon aria-hidden="true" />,
        onSelect: () => void saved(markPieceDone(item.id, !done)).then((result) => (result.error ? failed(result.error) : router.refresh())),
      },
    ];
  };

  if (none && !kept.length) return <ListEmpty>{none}</ListEmpty>;
  const all = { label, now: 0, sections: kept.length ? [{ id: "essays", ...heading, items: kept }] : [], onRemove: remove, actions };
  return heading ? <Rows {...all} /> : <DataTable {...all} table={{ list: "health-essays", columns: [{ id: "step", label: "Step" }] }} />;
}
