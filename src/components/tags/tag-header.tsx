"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useId, useState, useTransition } from "react";

import { DeleteDialog } from "@/components/tags/delete-dialog";
import { MergeDialog, type Merging } from "@/components/tags/merge-dialog";
import { NameField } from "@/components/tags/name-field";
import { TagMenu } from "@/components/tags/tag-menu";
import { offerUndo, tellKept } from "@/components/tags/undo";
import { items } from "@/components/tags/words";
import { parseTagName } from "@/lib/notes/note-input";
import { deleteTag, type KeptNote, mergeTags, renameTag, restoreTag, undoMerge } from "@/lib/tags/actions";
import { nameProblem } from "@/lib/tags/names";
import type { CountedTag } from "@/lib/tags/queries";

type Shared = {
  name: string;
  editing: string | null;
  problem: string | null;
  problemId: string;
  startRename: () => void;
  stopRename: () => void;
  saveName: (raw: string) => void;
  startMerge: () => void;
  startDelete: () => void;
};

const TagContext = createContext<Shared | null>(null);

function useTag() {
  const shared = use(TagContext);
  if (!shared) throw new Error("Used outside TagActions");
  return shared;
}

/**
 * Around a tag's own page (decisions 0044 and 0045): what can be done to the
 * tag. The bar holds its menu, the same one a row has on the Tags page, and
 * the top of the list holds the field its name is changed in.
 */
export function TagActions({ tag, tags, children }: { tag: CountedTag; tags: CountedTag[]; children: React.ReactNode }) {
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

  const shared: Shared = {
    name: tag.name,
    editing,
    problem,
    problemId,
    startRename: () => {
      setProblem(null);
      setEditing(tag.name);
    },
    stopRename: () => {
      setEditing(null);
      setProblem(null);
    },
    saveName,
    startMerge: () => setMerging({ source: tag, target: null }),
    startDelete: () => setDeleting(true),
  };

  return (
    <TagContext value={shared}>
      {children}
      <DeleteDialog tag={deleting ? tag : null} onClose={() => setDeleting(false)} onConfirm={remove} />
      <MergeDialog
        merging={merging}
        tags={tags}
        onChoose={(target) => setMerging((now) => now && { source: now.source, target })}
        onClose={() => setMerging(null)}
        onConfirm={merge}
      />
    </TagContext>
  );
}

/** The tag's menu, at the right end of the bar. */
export function TagActionsMenu() {
  const { name, startRename, startMerge, startDelete } = useTag();
  return <TagMenu name={name} onRename={startRename} onMerge={startMerge} onDelete={startDelete} />;
}

/** At the top of the list: the field the tag's name is changed in, and anything wrong with what was asked. */
export function TagRename() {
  const { name, editing, problem, problemId, saveName, stopRename } = useTag();
  if (editing === null && !problem) return null;
  return (
    <div className="flex flex-col gap-step-1 pb-step-2">
      {editing !== null && (
        <div className="flex min-h-control min-w-0 items-center ps-2.75">
          <NameField
            label={`Rename ${name}`}
            save="Save"
            value={editing}
            describedBy={problem ? problemId : undefined}
            onSave={saveName}
            onCancel={stopRename}
          />
        </div>
      )}
      {problem && (
        <p id={problemId} role="alert" className="text-ui text-pretty text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
