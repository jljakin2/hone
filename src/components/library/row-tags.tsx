"use client";

import { TagIcon, TagsIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { type PickedTag, TagDialog } from "@/components/library/tag-dialog";
import { showStatus } from "@/components/shell/bar-status";
import type { MenuAction } from "@/components/shell/menu";
import type { RowItem, RowTag } from "@/components/shell/row-area";
import { readTags, tagNotes, untagNotes } from "@/lib/notes/actions";

/** Says something in the bar for a moment, or an error until the next thing is said. */
export const say = (message: string, tone?: "error") => {
  showStatus({ message, tone });
  if (!tone) setTimeout(() => showStatus((now) => (now?.message === message ? null : now)), 3000);
};

// An essay written in Hone is kept apart from the notes.
const isPiece = (row: RowItem) => row.href.startsWith("/pieces/");

const byName = (a: RowTag, b: RowTag) => a.name.localeCompare(b.name);

type Asked = { ids: string[]; how: "one" | "add" | "remove"; title: string };

/**
 * Tags put on rows and taken off them from their list, one row or all those
 * ticked, through the one tag finder. A row shows its new tags at once, and
 * the old ones again if they did not save. A list that does not hold its
 * rows' tags, such as the inbox, leaves `tags` out, and they are read when
 * the finder opens.
 */
export function useRowTags({ rows, tags }: { rows: RowItem[]; tags?: PickedTag[] }) {
  const router = useRouter();
  // Changed here and not yet in the rows the server sends.
  const [changed, setChanged] = useState<{ from: RowItem[]; tags: ReadonlyMap<string, RowTag[]> }>({ from: rows, tags: new Map() });
  // Tags that were read here are in no row, so a new set of rows does not bring them.
  if (tags && changed.from !== rows) setChanged({ from: rows, tags: new Map() });
  const [asked, setAsked] = useState<Asked | null>(null);
  const [read, setRead] = useState<{ tags: PickedTag[] } | null>(null);
  const last = useRef<string | undefined>(undefined);

  const pieces = new Set(rows.filter(isPiece).map((row) => row.id));
  const own = new Map(rows.map((row) => [row.id, row.tags ?? []]));
  const tagsOf = (id: string) => changed.tags.get(id) ?? own.get(id) ?? [];
  const put = (next: Iterable<readonly [string, RowTag[]]>) => setChanged((now) => ({ ...now, tags: new Map([...now.tags, ...next]) }));

  function open(items: RowItem[], how: Asked["how"]) {
    last.current = items[0]?.id;
    setAsked({ ids: items.map((item) => item.id), how, title: items.length === 1 ? items[0].title || "this" : `${items.length.toLocaleString("en-GB")} selected` });
    if (tags) return;
    setRead(null);
    readTags(items.map((item) => item.id)).then(
      (found) => {
        setRead({ tags: found.tags });
        put(items.map((item) => [item.id, found.on[item.id] ?? []] as const));
      },
      () => {
        setAsked(null);
        say("The tags didn't load. Try again.", "error");
      },
    );
  }

  const split = (ids: string[]) => [ids.filter((id) => !pieces.has(id)), ids.filter((id) => pieces.has(id))] as const;

  function change(tag: RowTag, add: boolean) {
    const ids = (asked?.ids ?? []).filter((id) => tagsOf(id).some((one) => one.id === tag.id) !== add);
    if (!ids.length) return;
    const before = ids.map((id) => [id, tagsOf(id)] as const);
    put(before.map(([id, had]) => [id, add ? [...had, tag].sort(byName) : had.filter((one) => one.id !== tag.id)] as const));
    const back = () => {
      put(before);
      say("That didn't save. Try again.", "error");
    };
    const [notes, essays] = split(ids);
    void (add ? tagNotes(notes, { id: tag.id }, essays) : untagNotes(notes, tag.id, essays)).then((result) => result.error && back(), back);
  }

  function create(name: string) {
    const ids = asked?.ids ?? [];
    const [notes, essays] = split(ids);
    void tagNotes(notes, { name }, essays).then(
      ({ tag, error }) => {
        if (!tag) return say(error ?? "That didn't save. Try again.", "error");
        put(ids.map((id) => [id, [...tagsOf(id).filter((one) => one.id !== tag.id), tag].sort(byName)] as const));
      },
      () => say("That didn't save. Try again.", "error"),
    );
  }

  const all = tags ?? read?.tags ?? [];
  const held = asked?.ids.map((id) => new Set(tagsOf(id).map((tag) => tag.id))) ?? [];
  const onAll = new Set(held.length ? [...held[0]].filter((id) => held.every((one) => one.has(id))) : []);
  const onAny = [...new Map(asked?.ids.flatMap((id) => tagsOf(id)).map((tag) => [tag.id, tag]) ?? []).values()].sort(byName);

  return {
    /** A row's tags as they stand now. */
    tagsOf,
    /** The row's own list to tick. */
    open: (item: RowItem) => open([item], "one"),
    /** For every row ticked. */
    many: (items: RowItem[]): MenuAction[] => [
      { id: "add-tag", label: "Add tag…", icon: <TagIcon aria-hidden="true" />, onSelect: () => open(items, "add") },
      { id: "remove-tag", label: "Remove tag…", icon: <TagsIcon aria-hidden="true" />, onSelect: () => open(items, "remove") },
    ],
    dialog: (
      <TagDialog
        title={asked?.title ?? null}
        tags={asked?.how === "remove" ? onAny : all}
        // Taking off lists only what is on them, so there is nothing to mark.
        on={asked?.how === "remove" ? new Set() : onAll}
        removes={asked?.how === "remove"}
        loading={!tags && !read}
        onToggle={(tag, add) => {
          if (asked?.how === "remove") change(tag, false);
          // With several, a tag that is on all of them already is left there: Remove tag takes it off.
          else if (add || asked?.how === "one") change(tag, add);
        }}
        onCreate={create}
        onClose={() => {
          setAsked(null);
          router.refresh();
        }}
        // Back to the row the tags are on.
        onClosed={() => document.querySelector<HTMLElement>(`[data-row="${last.current}"] a[data-row-link]`)?.focus()}
      />
    ),
  };
}
