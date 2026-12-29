"use client";

import { PlusIcon } from "lucide-react";
import { createContext, use, useEffect, useId, useRef, useState, useTransition } from "react";

import { KindIcon } from "@/components/shell/icons";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { addTag, createTag, removeTag, type TagResult } from "@/lib/notes/actions";
import { tagNameMax } from "@/lib/notes/note-input";
import type { CountedTag, Tag } from "@/lib/notes/queries";
import { aboutToMove } from "@/lib/motion";
import { dropTagChange, heldTagChanges, holdTagChange, tagChangeSaved } from "@/lib/notes/tag-changes";
import { cn } from "@/lib/utils";

const plain = ({ id, name }: Tag) => ({ id, name });
const byName = (a: Tag, b: Tag) => a.name.localeCompare(b.name);

/** A note's tags as its page has them now, and the ways to change them. */
export type NoteTags = {
  /** Every tag the writer has, with how many things carry each. */
  tags: CountedTag[];
  selected: Tag[];
  error?: string;
  add: (tag: Tag) => void;
  remove: (tag: Tag) => void;
  create: (name: string) => void;
};

/** Where a change to the tags goes: the note, or an essay written in Hone. */
export type TagSaves = {
  add: (id: string, tagId: string) => Promise<TagResult>;
  remove: (id: string, tagId: string) => Promise<TagResult>;
  create: (id: string, name: string) => Promise<TagResult>;
};

const onNote: TagSaves = {
  add: (id, tagId) => addTag(id, tagId),
  remove: (id, tagId) => removeTag(id, tagId),
  create: (id, name) => createTag(id, name),
};

/**
 * The tags on one note. Each change shows at once and is saved behind it; one
 * that fails undoes only itself. `onChange` hears each change as it is made,
 * and again, turned round, if it fails. One made just before a reload shows on
 * the page that comes back, and goes again if it had no answer.
 */
export function useNoteTags({
  noteId,
  noteTags,
  allTags,
  onChange,
  saves = onNote,
}: {
  noteId: string;
  noteTags: Tag[];
  allTags: CountedTag[];
  saves?: TagSaves;
  onChange?: (name: string, on: boolean) => void;
}): NoteTags {
  const [tags, setTags] = useState(allTags);
  const [selected, setSelected] = useState(noteTags);
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();
  const heard = useRef(onChange);
  useEffect(() => {
    heard.current = onChange;
  });

  const count = (id: string, by: number) =>
    setTags((current) => current.map((tag) => (tag.id === id ? { ...tag, count: Math.max(0, tag.count + by) } : tag)));

  function save(held: { id?: string; name: string; on: boolean }, change: Promise<TagResult>, undo: () => void, then?: (result: TagResult) => void) {
    const key = holdTagChange(noteId, held);
    setError(undefined);
    startTransition(async () => {
      // A change that never reached the server (offline, a dropped connection) is said like any other that failed.
      const result = await change.catch((): TagResult => ({ error: "That didn't save. Try again." }));
      if (result.error) {
        dropTagChange(noteId, key);
        undo();
        setError(result.error);
      } else {
        tagChangeSaved(noteId, key, result.tag?.id);
        then?.(result);
      }
    });
  }

  const put = (tag: Tag) => setSelected((current) => (current.some((one) => one.id === tag.id) ? current : [...current, tag].sort(byName)));
  const made = ({ tag }: TagResult) => {
    if (!tag) return;
    // Made on the server first, so the press that asked for it is past.
    aboutToMove({ flies: false });
    setTags((current) => (current.some((one) => one.id === tag.id) ? current : [...current, { ...tag, count: 1 }].sort(byName)));
    put(tag);
  };
  const take = (tag: Tag) => setSelected((current) => current.filter((one) => one.id !== tag.id));

  // The note's hidden line went with the words it was kept with, so it is touched here only to turn a change that failed again round.
  useEffect(() => {
    let here = true;
    const putBack = () => {
      if (!here) return;
      for (const { id, name, on, done } of heldTagChanges(noteId)) {
        const tag = id === undefined ? undefined : { id, name };
        if (tag) (on ? put : take)(tag);
        if (done) continue;
        const back = () => {
          if (tag) (on ? take : put)(tag);
          heard.current?.(name, !on);
        };
        if (!tag) save({ name, on }, saves.create(noteId, name), back, made);
        else if (on) save({ ...tag, on }, saves.add(noteId, tag.id), back);
        else save({ ...tag, on }, saves.remove(noteId, tag.id), back);
      }
    };
    void Promise.resolve().then(putBack);
    return () => {
      here = false;
    };
    // Once, as the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId]);

  return {
    tags,
    selected,
    error,
    add(tag) {
      if (selected.some((one) => one.id === tag.id)) return;
      aboutToMove();
      put(tag);
      count(tag.id, 1);
      heard.current?.(tag.name, true);
      save({ ...plain(tag), on: true }, saves.add(noteId, tag.id), () => {
        take(tag);
        count(tag.id, -1);
        heard.current?.(tag.name, false);
      });
    },
    remove(tag) {
      aboutToMove();
      take(tag);
      count(tag.id, -1);
      heard.current?.(tag.name, false);
      save({ ...plain(tag), on: false }, saves.remove(noteId, tag.id), () => {
        put(tag);
        count(tag.id, 1);
        heard.current?.(tag.name, true);
      });
    },
    create(name) {
      heard.current?.(name, true);
      save({ name, on: true }, saves.create(noteId, name), () => heard.current?.(name, false), made);
    },
  };
}

const ShareContext = createContext<((tags: NoteTags | null) => void) | null>(null);
const SharedContext = createContext<NoteTags | null>(null);

/** Lets the tags under a note's title and the ones in its panel be the same tags. */
export function NoteTagsProvider({ children }: { children: React.ReactNode }) {
  const [shared, setShared] = useState<NoteTags | null>(null);
  return (
    <ShareContext value={setShared}>
      <SharedContext value={shared}>{children}</SharedContext>
    </ShareContext>
  );
}

/** Gives the note's tags to the panel beside it. */
export function useShareTags(noteTags: NoteTags) {
  const share = use(ShareContext);
  const { tags, selected, error } = noteTags;
  useEffect(() => {
    share?.(noteTags);
    // The ways to change them read only what is listed here and refs, so a key typed in the note passes nothing on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share, tags, selected, error]);
  useEffect(() => () => share?.(null), [share]);
}

/** Every tag the writer has, those on the note first and ticked, with a field to search them and a row to create the name typed. */
export function TagList({
  label,
  note,
  query,
  onQuery,
  className,
  listClassName,
  ...props
}: {
  /** The field's name, for a screen reader. */
  label: string;
  note: NoteTags;
  query: string;
  onQuery: (query: string) => void;
  className?: string;
  listClassName?: string;
} & Pick<React.ComponentProps<typeof Command>, "value" | "onValueChange">) {
  const { tags, selected } = note;
  const typed = query.trim().replace(/\s+/g, " ");
  const has = (id: string) => selected.some((tag) => tag.id === id);
  const matching = typed ? tags.filter((tag) => tag.name.toLowerCase().includes(typed.toLowerCase())) : tags;
  const exists = tags.some((tag) => tag.name.toLowerCase() === typed.toLowerCase());
  // The tags already on it come first, so taking one off is never a search.
  const onNote = matching.filter((tag) => has(tag.id));
  const others = matching.filter((tag) => !has(tag.id));
  const row = (tag: CountedTag) => (
    <CommandItem
      key={tag.id}
      value={tag.id}
      data-checked={has(tag.id)}
      onSelect={() => {
        if (has(tag.id)) note.remove(tag);
        else note.add(tag);
        onQuery("");
      }}
    >
      <span className="min-w-0 flex-1 truncate">{tag.name}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{tag.count.toLocaleString("en-GB")}</span>
    </CommandItem>
  );
  return (
    <Command shouldFilter={false} label={label} className={className} {...props}>
      <CommandInput value={query} onValueChange={onQuery} placeholder="Search or create a tag…" maxLength={tagNameMax} />
      <CommandList className={listClassName}>
        {!matching.length && !typed && <CommandEmpty>No tags yet. Type a name to create one.</CommandEmpty>}
        {onNote.length > 0 && <CommandGroup heading="On this">{onNote.map(row)}</CommandGroup>}
        {others.length > 0 && <CommandGroup heading={onNote.length ? "Your tags" : undefined}>{others.map(row)}</CommandGroup>}
        {typed && !exists && (
          <>
            {matching.length > 0 && <CommandSeparator />}
            <CommandGroup>
              <CommandItem
                value={`create:${typed}`}
                onSelect={() => {
                  note.create(typed);
                  onQuery("");
                }}
              >
                <PlusIcon aria-hidden="true" className="text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">Create “{typed}”</span>
              </CommandItem>
            </CommandGroup>
          </>
        )}
      </CommandList>
    </Command>
  );
}

const nothing = () => {};

/** In the panel: every tag, to tick on and off. What is under the title follows, and the other way round. */
export function TagSection({ noteTags, allTags }: { noteTags: Tag[]; allTags: CountedTag[] }) {
  return <TagPanel shared={use(SharedContext)} noteTags={noteTags} allTags={allTags} />;
}

/** The same, for tags that are shown nowhere else on the page. */
export function TagPanel({ shared, noteTags = [], allTags = [] }: { shared: NoteTags | null; noteTags?: Tag[]; allTags?: CountedTag[] }) {
  const [query, setQuery] = useState("");
  // On none to begin with. The list would go to its first tag as it opens, and scroll the panel down to it.
  const [at, setAt] = useState("none");
  const headingId = useId();
  // As the page arrives, before the note's own controls have joined it.
  const note = shared ?? { tags: allTags, selected: noteTags, add: nothing, remove: nothing, create: nothing };
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-step-2">
      <h3 id={headingId} className="flex items-baseline gap-step-2 text-ui font-medium">
        <KindIcon name="tag" className="self-center" />
        Tags
        {note.selected.length > 0 && <span className="font-normal text-muted-foreground tabular-nums">{note.selected.length}</span>}
      </h3>
      <TagList
        label="Find a tag"
        note={note}
        query={query}
        onQuery={setQuery}
        value={at}
        onValueChange={setAt}
        className={cn("h-auto rounded-lg border", !shared && "pointer-events-none")}
        listClassName="max-h-44"
      />
      {note.error && (
        <p role="alert" className="text-ui text-destructive">
          {note.error}
        </p>
      )}
    </section>
  );
}
