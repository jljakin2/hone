"use client";

import { PenLineIcon, ShapesIcon, TagIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useDeleteUndo } from "@/components/library/delete-undo";
import { TagDialog, type PickedTag } from "@/components/library/tag-dialog";
import { showStatus } from "@/components/shell/bar-status";
import { setGone } from "@/components/shell/count";
import { type RowAction, type RowItem, Rows, type RowSection, type RowTag } from "@/components/shell/row";
import { addTag, createTag, removeTag, setKind } from "@/lib/notes/actions";
import { kindLabels, primitiveKinds, type Kind } from "@/lib/notes/kinds";
import { gatherNote } from "@/lib/pieces/actions";

/** A note's row, with what its menu needs to know: a primitive's kind, which the menu changes. */
export type NoteRow = RowItem & { primitive?: Kind | null };

export type NoteSection = Omit<RowSection, "items"> & { items: NoteRow[] };

type PrimitiveKind = (typeof primitiveKinds)[number];

const kindChoices = primitiveKinds.map((kind) => ({ value: kind as string, label: kindLabels[kind] }));

const say = (message: string, tone?: "error") => {
  showStatus({ message, tone });
  if (!tone) setTimeout(() => showStatus(null), 3000);
};

/**
 * A list of notes read on the server, with what can be done to one from its
 * row: a primitive's kind changed, a tag added, the primitive added to an
 * atomic essay in progress, and any of them deleted, with an undo in the bar.
 * Each uses the action the note's own page and the essay's steps already use.
 */
export function NoteRows({
  label,
  sections,
  now,
  tags,
  essays,
  beside,
  extra,
  onOpen,
  pane,
}: {
  label: string;
  sections: NoteSection[];
  now: number;
  /** Every tag the writer has, for a row's menu. */
  tags?: PickedTag[];
  /** The atomic essays in progress, for a primitive's menu. */
  essays?: { id: string; claim: string }[];
  /** On a page that shows a note beside its list: which, what a click on a row does, and what to do as one is deleted or comes back. */
  beside?: {
    current?: string | null;
    onOpen?: (id: string) => void;
    onGone: (id: string, gone: boolean) => void;
  };
  /** Opens a row in place of following its link. */
  onOpen?: (id: string) => void;
  /** The list is in a pane that scrolls by itself. */
  pane?: boolean;
  /** What else the page's rows can do, first in their menu. */
  extra?: (row: NoteRow) => RowAction[];
}) {
  const router = useRouter();
  // Deleted here and not yet gone from the list the server sends.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  // Changed here and not yet in the list the server sends: a row's kind, a row's tags.
  const [changed, setChanged] = useState<{ from: NoteSection[]; kinds: Map<string, PrimitiveKind>; tags: Map<string, RowTag[]> }>({
    from: sections,
    kinds: new Map(),
    tags: new Map(),
  });
  if (changed.from !== sections) setChanged({ from: sections, kinds: new Map(), tags: new Map() });
  const [tagging, setTagging] = useState<string | null>(null);
  const lastTagged = useRef<string | null>(null);

  const remove = useDeleteUndo({
    hide: (id) => {
      setHidden((ids) => new Set(ids).add(id));
      beside?.onGone(id, true);
    },
    show: (id) => {
      setHidden((ids) => {
        const next = new Set(ids);
        next.delete(id);
        return next;
      });
      beside?.onGone(id, false);
    },
    plainKey: beside !== undefined,
    settled: () => router.refresh(),
  });

  const rows = sections.flatMap((section) => section.items);
  const gone = rows.filter((row) => hidden.has(row.id)).length;
  // The bar's counts go down with the row, before the server is asked again.
  useEffect(() => {
    setGone(gone);
    return () => setGone(0);
  }, [gone]);

  const tagsOf = (row: NoteRow) => changed.tags.get(row.id) ?? row.tags ?? [];
  const setTags = (id: string, next: RowTag[]) => setChanged((now) => ({ ...now, tags: new Map(now.tags).set(id, next) }));

  function actions(item: RowItem): RowAction[] {
    const row = rows.find((one) => one.id === item.id);
    if (!row) return [];
    // Anything filed can be tagged. A capture gets its tags where it is written.
    const tag: RowAction[] = tags && row.removable ? [{ id: "tag", label: "Add tag…", icon: <TagIcon aria-hidden="true" />, onSelect: () => setTagging(row.id) }] : [];
    if (row.primitive === undefined) return [...(extra?.(row) ?? []), ...tag];
    return [
      ...(extra?.(row) ?? []),
      {
        id: "kind",
        label: "Change kind",
        icon: <ShapesIcon aria-hidden="true" />,
        choices: kindChoices,
        value: changed.kinds.get(row.id) ?? row.primitive ?? "",
        onChoose: (value) => {
          const kind = primitiveKinds.find((one) => one === value);
          if (!kind) return;
          setChanged((now) => ({ ...now, kinds: new Map(now.kinds).set(row.id, kind) }));
          void setKind(row.id, kind).then((result) => {
            if (!result.error) return router.refresh();
            setChanged((now) => {
              const kinds = new Map(now.kinds);
              kinds.delete(row.id);
              return { ...now, kinds };
            });
            say(result.error, "error");
          });
        },
      },
      ...tag,
      ...(essays
        ? [
            {
              id: "essay",
              label: "Add to an essay",
              icon: <PenLineIcon aria-hidden="true" />,
              choices: essays.map((essay) => ({ value: essay.id, label: essay.claim || "No claim yet" })),
              none: "No atomic essay in progress",
              onChoose: (value: string) => {
                const essay = essays.find((one) => one.id === value);
                void gatherNote(value, row.id).then((result) =>
                  result.error ? say(result.error, "error") : say(`Added to “${essay?.claim || "No claim yet"}”.`),
                );
              },
            },
          ]
        : []),
    ];
  }

  const shown = sections
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => !hidden.has(item.id))
        .map((item) => {
          const kind = changed.kinds.get(item.id);
          return { ...item, ...(kind ? { kind: kindLabels[kind] } : {}), tags: item.tags && tagsOf(item) };
        }),
    }))
    .filter((section) => section.items.length > 0);

  const tagged = rows.find((row) => row.id === tagging);

  return (
    <>
      <Rows
        label={label}
        sections={shown}
        now={now}
        onRemove={remove}
        actions={actions}
        onOpen={onOpen ?? beside?.onOpen}
        current={beside?.current}
        narrow={beside !== undefined}
        pane={pane || beside !== undefined}
      />
      {tags && (
        <TagDialog
          title={tagged ? tagged.title || "this" : null}
          tags={tags}
          on={new Set(tagged ? tagsOf(tagged).map((tag) => tag.id) : [])}
          onToggle={(tag, add) => {
            if (!tagged) return;
            const before = tagsOf(tagged);
            setTags(tagged.id, add ? [...before, tag] : before.filter((one) => one.id !== tag.id));
            void (add ? addTag(tagged.id, tag.id) : removeTag(tagged.id, tag.id)).then((result) => {
              if (!result.error) return;
              setTags(tagged.id, before);
              say(result.error, "error");
            });
          }}
          onCreate={(name) => {
            if (!tagged) return;
            const before = tagsOf(tagged);
            void createTag(tagged.id, name).then((result) => {
              if (result.tag) setTags(tagged.id, [...before.filter((one) => one.id !== result.tag!.id), result.tag]);
              else say(result.error ?? "That didn't save. Try again.", "error");
            });
          }}
          onClose={() => {
            lastTagged.current = tagging;
            setTagging(null);
            router.refresh();
          }}
          // Back to the row the tags are on.
          onClosed={() => document.querySelector<HTMLElement>(`[data-row="${lastTagged.current}"] a[data-row-link]`)?.focus()}
        />
      )}
    </>
  );
}
