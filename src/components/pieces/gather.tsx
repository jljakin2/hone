"use client";

import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { StoneMap } from "@/components/notes/stone-map";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { kindLabels } from "@/lib/notes/kinds";
import { type FarLink, layoutStones, type StoneNote, type Stones } from "@/lib/notes/stones";
import { gatherNote, removeGatheredNote } from "@/lib/pieces/actions";
import type { GatheredNote, TagCount, TaggedNote } from "@/lib/pieces/queries";

import { saveInOrder } from "./attempt";
import { gatherHref, noteFromPiece } from "./gathered-notes";
import { NoteSearch } from "./open-note";

type GatherProps = {
  pieceId: string;
  tags: TagCount[];
  ticked: string[];
  /** Every note with a tag, by title, with its tags, so ticking a tag lists its notes at once. */
  tagged: TaggedNote[];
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
export function Gather({ pieceId, tags, ticked: tickedAtLoad, tagged, gathered, centre, farLinks }: GatherProps) {
  const [ticked, setTicked] = useState(tickedAtLoad);
  // What the writer sees: the server's list, with their changes on it at once.
  // Kept in plain state, not a transition, so a save being sent again never
  // holds a click on a link.
  const [shown, setShown] = useState(gathered);
  const [saving, setSaving] = useState(0);
  const [fromServer, setFromServer] = useState(gathered);
  if (gathered !== fromServer) {
    setFromServer(gathered);
    // A list from the server replaces the shown one only while no change is on its way.
    if (!saving) setShown(gathered);
  }
  const [error, setError] = useState<string>();
  const [retrying, setRetrying] = useState(false);
  const [send] = useState(() => saveInOrder(setRetrying));

  const gatheredIds = new Set(shown.map((note) => note.id));
  // The stones follow the list at once; the one gathered last sits first.
  const stones = layoutStones(
    centre,
    [...shown].reverse().map(({ id, title }) => ({ id, title })),
    farLinks,
  );

  const underTags = tagged.filter((note) => note.tagIds.some((id) => ticked.includes(id)));

  // Nothing is asked of the server: the list follows the ticks in the same
  // frame, and the address keeps them, so a link back to Gather has them.
  function tick(tagId: string, on: boolean) {
    const next = on ? [...ticked, tagId] : ticked.filter((id) => id !== tagId);
    setTicked(next);
    window.history.replaceState(null, "", gatherHref(pieceId, next));
  }

  // Changes go one at a time, in the order clicked, so an add and a remove of
  // the same note land in that order. A change that does not reach the server
  // stays on screen and is sent again on its own, holding the ones after it.
  // Until each is done, leaving the page asks first.
  async function save(action: () => Promise<{ error?: string }>, undo: () => void) {
    setError(undefined);
    setSaving((count) => count + 1);
    const result = await send(action);
    setSaving((count) => count - 1);
    if (result.error) {
      setError(result.error);
      undo();
    }
  }

  const add = (note: GatheredNote) => {
    if (gatheredIds.has(note.id)) return;
    setShown((notes) => [...notes, note]);
    void save(
      () => gatherNote(pieceId, note.id),
      () => setShown((notes) => notes.filter((one) => one.id !== note.id)),
    );
  };
  const remove = (note: GatheredNote) => {
    const at = shown.findIndex((one) => one.id === note.id);
    setShown((notes) => notes.filter((one) => one.id !== note.id));
    void save(
      () => removeGatheredNote(pieceId, note.id),
      () => setShown((notes) => (notes.some((one) => one.id === note.id) ? notes : notes.toSpliced(at, 0, note))),
    );
  };

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[12rem_minmax(0,1fr)] xl:grid-cols-[12rem_minmax(0,1fr)_20rem]">
      <TagTicks tags={tags} ticked={ticked} onTick={tick} />
      <div className="flex min-w-0 flex-col gap-6">
        <NoteSearch
          label="Add a primitive by title"
          onPick={add}
          leaveOut={{ ids: gatheredIds, reason: "Already gathered." }}
        />
        <NotesUnderTags
          pieceId={pieceId}
          ticked={ticked}
          notes={underTags}
          gatheredIds={gatheredIds}
          onAdd={add}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-10 lg:col-start-2 xl:col-start-3 xl:row-start-1">
        <GatheredList
          pieceId={pieceId}
          ticked={ticked}
          notes={shown}
          error={error}
          retrying={retrying}
          onRemove={remove}
        />
        <GatherStones pieceId={pieceId} ticked={ticked} stones={stones} />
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
        <p className="text-sm text-muted-foreground text-pretty">No tags yet. Tag a primitive and it shows here.</p>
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
  const count = `${tag.noteCount} ${tag.noteCount === 1 ? "primitive" : "primitives"}`;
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

function NotesUnderTags({
  pieceId,
  ticked,
  notes,
  gatheredIds,
  onAdd,
}: {
  pieceId: string;
  ticked: string[];
  notes: GatheredNote[];
  gatheredIds: Set<string>;
  onAdd: (note: GatheredNote) => void;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-sm font-medium text-balance">
        Primitives under the ticked tags
      </h2>
      {!ticked.length ? (
        <p className="text-sm text-muted-foreground text-pretty">Tick a tag to see the primitives under it.</p>
      ) : notes.length ? (
        <ul aria-label="Under the ticked tags" className="flex flex-col gap-px">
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
                  className="shrink-0 select-none"
                >
                  Add
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground text-pretty">No primitives under these tags.</p>
      )}
    </section>
  );
}

function GatheredList({
  pieceId,
  ticked,
  notes,
  error,
  retrying,
  onRemove,
}: {
  pieceId: string;
  ticked: string[];
  notes: GatheredNote[];
  error?: string;
  retrying: boolean;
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
      <p role="status" className="text-sm text-muted-foreground text-pretty empty:hidden">
        {retrying ? "Not saved yet. Retrying." : ""}
      </p>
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
        <p className="text-sm text-muted-foreground text-pretty">Add a primitive and the stones appear around the atomic essay.</p>
      ) : (
        <>
          <StoneMap
            stones={stones}
            label="Map around this atomic essay"
            centreLabel="This atomic essay"
            nearLabel="Gathered for this atomic essay"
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
