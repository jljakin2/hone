"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { DeleteDialog } from "@/components/tags/delete-dialog";
import { MergeDialog, type Merging } from "@/components/tags/merge-dialog";
import { NameField } from "@/components/tags/name-field";
import { TagMenu } from "@/components/tags/tag-menu";
import { offerUndo, tellKept } from "@/components/tags/undo";
import { items, number } from "@/components/tags/words";
import { parseTagName } from "@/lib/notes/note-input";
import { deleteTag, type KeptNote, mergeTags, renameTag, restoreTag, undoMerge } from "@/lib/tags/actions";
import { nameProblem } from "@/lib/tags/names";
import type { CountedTag } from "@/lib/tags/queries";

/**
 * The top of a tag's own page: where it sits (under Tags), its name and how
 * many items carry it, as on the Tags page, and the same menu a row has there.
 */
export function TagHeader({ tag, tags }: { tag: CountedTag; tags: CountedTag[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // What is in the field while the name is being changed.
  const [editing, setEditing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [merging, setMerging] = useState<Merging | null>(null);
  const [deleting, setDeleting] = useState(false);
  const problemId = useId();

  /** Runs an undo, then shows the page again as it now is. */
  const undo = (put: () => Promise<{ error?: string; kept?: KeptNote[] }>, into?: string) =>
    startTransition(async () => {
      const result = await put();
      router.refresh();
      if (result.kept && into) tellKept(result.kept, into, (id) => router.push(`/notes/${id}`));
    });

  function saveName(raw: string) {
    const name = parseTagName(raw);
    if (!name) return setProblem(nameProblem(raw));
    setProblem(null);
    if (name === tag.name) return setEditing(null);
    const other = tags.find((one) => one.id !== tag.id && one.name.toLowerCase() === name.toLowerCase());
    if (other) {
      setEditing(null);
      return setMerging({ source: tag, target: other, typed: true });
    }
    startTransition(async () => {
      const result = await renameTag(tag.id, name);
      if ("error" in result) return setProblem(result.error);
      setEditing(null);
      if ("taken" in result) {
        setMerging({ source: tag, target: tags.find((one) => one.id === result.taken.id) ?? { ...result.taken, items: 0, filePath: null, fileHasText: false }, typed: true });
      }
    });
  }

  function merge(source: CountedTag, target: CountedTag) {
    setMerging(null);
    startTransition(async () => {
      const result = await mergeTags(source.id, target.id);
      if ("error" in result) return setProblem(result.error);
      // This tag is gone: on to the one it went into.
      router.replace(`/tags/${target.id}`);
      const { undo: token } = result;
      if (!token) return;
      offerUndo({
        title: `Merged “${source.name}”`,
        description: `${items(result.items)} now carry “${target.name}”.`,
        undo: () => undo(() => undoMerge(token), target.name),
      });
    });
  }

  function remove() {
    setDeleting(false);
    startTransition(async () => {
      const result = await deleteTag(tag.id);
      if ("error" in result) return setProblem(result.error);
      router.replace("/tags");
      offerUndo({
        title: `Deleted “${tag.name}”`,
        description: tag.items ? `It came off ${items(tag.items)}.` : undefined,
        undo: () => undo(() => restoreTag(result.snapshot)),
      });
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-8 items-center gap-3">
        <div className="flex min-w-0 flex-1 items-baseline gap-2 text-xl tracking-tight">
          <Link
            href="/tags"
            className="shrink-0 rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Tags
          </Link>
          <span aria-hidden="true" className="text-muted-foreground/60">
            /
          </span>
          {editing === null ? (
            <h1 title={tag.name} className="min-w-0 truncate font-semibold">
              {tag.name}
            </h1>
          ) : (
            <div className="flex min-w-0 flex-1 self-center ps-2.75 tracking-normal">
              <NameField
                label={`Rename ${tag.name}`}
                save="Save"
                value={editing}
                describedBy={problem ? problemId : undefined}
                onSave={saveName}
                onCancel={() => {
                  setEditing(null);
                  setProblem(null);
                }}
              />
            </div>
          )}
          {editing === null && (
            <span className="shrink-0 text-sm tracking-normal text-muted-foreground tabular-nums">
              {number(tag.items)}
              <span className="sr-only"> {tag.items === 1 ? "item" : "items"}</span>
            </span>
          )}
        </div>
        <TagMenu
          name={tag.name}
          variant="outline"
          onRename={() => {
            setProblem(null);
            setEditing(tag.name);
          }}
          onMerge={() => setMerging({ source: tag, target: null })}
          onDelete={() => setDeleting(true)}
        />
      </div>
      {problem && (
        <p id={problemId} role="alert" className="text-sm text-pretty text-destructive">
          {problem}
        </p>
      )}

      <DeleteDialog tag={deleting ? tag : null} onClose={() => setDeleting(false)} onConfirm={remove} />
      <MergeDialog
        merging={merging}
        tags={tags}
        onChoose={(target) => setMerging((now) => now && { source: now.source, target })}
        onClose={() => setMerging(null)}
        onConfirm={merge}
      />
    </div>
  );
}
