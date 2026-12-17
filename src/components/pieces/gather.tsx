"use client";

import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useState, useTransition } from "react";

import { StoneMap } from "@/components/notes/stone-map";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { kindLabels } from "@/lib/notes/kinds";
import { type FarLink, layoutStones, type StoneNote, type Stones } from "@/lib/notes/stones";
import { gatherNote, removeGatheredNote } from "@/lib/pieces/actions";
import type { GatheredNote, TagCount } from "@/lib/pieces/queries";

import { attempt } from "./attempt";
import { gatherHref, noteFromPiece } from "./gathered-notes";
import { NoteSearch } from "./open-note";

type Change = { add: GatheredNote } | { remove: string };

function applyChange(notes: GatheredNote[], change: Change) {
  if ("remove" in change) return notes.filter((note) => note.id !== change.remove);
  return notes.some((note) => note.id === change.add.id) ? notes : [...notes, change.add];
}

type GatherProps = {
  pieceId: string;
  tags: TagCount[];
  ticked: string[];
  /** The notes under the ticked tags, by title. */
  underTags: GatheredNote[];
  gathered: GatheredNote[];
  /** The piece, for the middle of the stones. */
  centre: StoneNote;
  /** Links from the gathered notes to notes one step further. */
  farLinks: FarLink[];
};

/**
 * Gather: the writer ticks their own tags to see the notes under them, finds
 * any note by title, and adds what could be useful. What is gathered is listed
 * beside, with the stepping stones around it. Hone suggests nothing here.
 */
export function Gather({ pieceId, tags, ticked, underTags, gathered, centre, farLinks }: GatherProps) {
  const router = useRouter();
  const [shownTicked, setShownTicked] = useOptimistic(ticked);
  const [ticking, startTicking] = useTransition();
  const [shown, change] = useOptimistic(gathered, applyChange);
  const [, startSaving] = useTransition();
  const [error, setError] = useState<string>();

  const gatheredIds = new Set(shown.map((note) => note.id));
  // The stones follow the list at once; the one gathered last sits first.
  const stones = layoutStones(
    centre,
    [...shown].reverse().map(({ id, title }) => ({ id, title })),
    farLinks,
  );

  function tick(tagId: string, on: boolean) {
    const next = on ? [...shownTicked, tagId] : shownTicked.filter((id) => id !== tagId);
    startTicking(() => {
      setShownTicked(next);
      router.replace(gatherHref(pieceId, next), { scroll: false });
    });
  }

  // Next.js runs server actions one at a time, in the order sent, so an add
  // and a remove of the same note land in the order clicked. Until each is
  // done, leaving the page asks first.
  function save(next: Change, action: () => Promise<{ error?: string }>) {
    setError(undefined);
    startSaving(async () => {
      change(next);
      const result = await attempt(action);
      if (result.error) setError(result.error);
    });
  }

  const add = (note: GatheredNote) => {
    if (!gatheredIds.has(note.id)) save({ add: note }, () => gatherNote(pieceId, note.id));
  };
  const remove = (note: GatheredNote) => save({ remove: note.id }, () => removeGatheredNote(pieceId, note.id));

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[12rem_minmax(0,1fr)] xl:grid-cols-[12rem_minmax(0,1fr)_20rem]">
      <TagTicks tags={tags} ticked={shownTicked} onTick={tick} />
      <div className="flex min-w-0 flex-col gap-6">
        <NoteSearch
          label="Add a note by title"
          onPick={add}
          leaveOut={{ ids: gatheredIds, reason: "Already gathered." }}
        />
        <NotesUnderTags
          pieceId={pieceId}
          ticked={shownTicked}
          notes={underTags}
          busy={ticking}
          gatheredIds={gatheredIds}
          onAdd={add}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-10 lg:col-start-2 xl:col-start-3 xl:row-start-1">
        <GatheredList pieceId={pieceId} ticked={shownTicked} notes={shown} error={error} onRemove={remove} />
        <GatherStones pieceId={pieceId} ticked={shownTicked} stones={stones} />
      </div>
    </div>
  );
}

function TagTicks({
  tags,
  ticked,
  onTick,
}: {
  tags: TagCount[];
  ticked: string[];
  onTick: (tagId: string, on: boolean) => void;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-sm font-medium">
        Tags
      </h2>
      {tags.length ? (
        <ul className="flex flex-col gap-px">
          {tags.map((tag) => (
            <li key={tag.id}>
              <TagTick tag={tag} checked={ticked.includes(tag.id)} onTick={onTick} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground text-pretty">No tags yet. Tag a note and it shows here.</p>
      )}
    </section>
  );
}

function TagTick({
  tag,
  checked,
  onTick,
}: {
  tag: TagCount;
  checked: boolean;
  onTick: (tagId: string, on: boolean) => void;
}) {
  const count = `${tag.noteCount} ${tag.noteCount === 1 ? "note" : "notes"}`;
  return (
    <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
      <Checkbox checked={checked} onCheckedChange={(on) => onTick(tag.id, on)} aria-label={`${tag.name} ${count}`} />
      <span aria-hidden="true" className="min-w-0 flex-1 truncate">
        {tag.name}
      </span>
      <span aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
        {tag.noteCount}
      </span>
    </label>
  );
}

function NoteTitle({ pieceId, ticked, note }: { pieceId: string; ticked: string[]; note: GatheredNote }) {
  return (
    <Link
      href={noteFromPiece(note.id, pieceId, ticked)}
      className="flex min-w-0 flex-1 items-baseline gap-2 rounded-md outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="min-w-0 truncate">{note.title}</span>
      {note.kind && <span className="shrink-0 text-xs text-muted-foreground">{kindLabels[note.kind]}</span>}
    </Link>
  );
}

export function NotesUnderTags({
  pieceId,
  ticked,
  notes,
  busy,
  gatheredIds,
  onAdd,
}: {
  pieceId: string;
  ticked: string[];
  notes: GatheredNote[];
  busy: boolean;
  gatheredIds: Set<string>;
  onAdd: (note: GatheredNote) => void;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} aria-busy={busy} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-sm font-medium text-balance">
        Notes under the ticked tags
      </h2>
      {!ticked.length ? (
        <p className="text-sm text-muted-foreground text-pretty">Tick a tag to see the notes under it.</p>
      ) : notes.length ? (
        <ul aria-label="Under the ticked tags" className="flex flex-col gap-px data-busy:opacity-60" data-busy={busy || undefined}>
          {notes.map((note) => (
            <li key={note.id} className="flex min-h-9 items-center gap-3 rounded-md px-2 py-1 text-sm hover:bg-accent/50">
              <NoteTitle pieceId={pieceId} ticked={ticked} note={note} />
              {gatheredIds.has(note.id) ? (
                <span className="flex shrink-0 items-center gap-1 px-2 text-xs text-muted-foreground select-none">
                  <CheckIcon aria-hidden="true" className="size-3.5" />
                  Added
                </span>
              ) : (
                <Button
                  variant="outline"
                  size="xs"
                  aria-label={`Add ${note.title}`}
                  onClick={() => onAdd(note)}
                  // While the ticked tags change, a note may be on its way out of the list.
                  disabled={busy}
                  className="shrink-0 select-none"
                >
                  Add
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground text-pretty">{busy ? "Looking…" : "No notes under these tags."}</p>
      )}
    </section>
  );
}

function GatheredList({
  pieceId,
  ticked,
  notes,
  error,
  onRemove,
}: {
  pieceId: string;
  ticked: string[];
  notes: GatheredNote[];
  error?: string;
  onRemove: (note: GatheredNote) => void;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-sm font-medium">
        Gathered{" "}
        <span className="font-normal text-muted-foreground tabular-nums">{notes.length}</span>
      </h2>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notes.length ? (
        <ul aria-label="Gathered" className="flex flex-col gap-px">
          {notes.map((note) => (
            <li key={note.id} className="flex min-h-9 items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-accent/50">
              <NoteTitle pieceId={pieceId} ticked={ticked} note={note} />
              <Button
                variant="muted"
                size="xs"
                aria-label={`Remove ${note.title}`}
                onClick={() => onRemove(note)}
                className="shrink-0"
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing gathered yet.</p>
      )}
    </section>
  );
}

/** The piece in the middle, what is gathered around it, and their links one step out. */
function GatherStones({ pieceId, ticked, stones }: { pieceId: string; ticked: string[]; stones: Stones }) {
  const headingId = useId();
  const { near, moreNear, moreFar } = stones;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-sm font-medium">
        Stepping stones
      </h2>
      {near.length === 0 ? (
        <p className="text-sm text-muted-foreground text-pretty">Add a note and the stones appear around the piece.</p>
      ) : (
        <>
          <StoneMap
            stones={stones}
            label="Map around this piece"
            centreLabel="This piece"
            nearLabel="Gathered for this piece"
            hrefFor={(id) => noteFromPiece(id, pieceId, ticked)}
          />
          {(moreNear > 0 || moreFar > 0) && (
            <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground text-pretty">
              {moreNear > 0 && <span>+{moreNear} more gathered</span>}
              {moreFar > 0 && <span>+{moreFar} more one step further</span>}
            </p>
          )}
        </>
      )}
    </section>
  );
}
