"use client";

import {
  CheckIcon,
  FootprintsIcon,
  InboxIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useId, useState } from "react";

import { StoneMap } from "@/components/notes/stone-map";
import { showStatus } from "@/components/shell/bar-status";
import { ListEmpty } from "@/components/shell/list-empty";
import { markOf } from "@/components/shell/mark";
import { Rows, type RowItem } from "@/components/shell/row";
import { showPanel, usePanel } from "@/components/shell/side-panel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { kindLabels } from "@/lib/notes/kinds";
import {
  type FarLink,
  layoutStones,
  type StoneNote,
  type Stones,
} from "@/lib/notes/stones";
import {
  findNotes,
  gatherNote,
  noteLines,
  removeGatheredNote,
} from "@/lib/pieces/actions";
import type {
  FoundNote,
  GatheredNote,
  Idea,
  TagCount,
  TaggedNote,
} from "@/lib/pieces/queries";

import { saveInOrder } from "./attempt";
import { essayPanels } from "./essay-bar";
import { FoundPrimitive, moveThroughRows } from "./found-primitive";
import { gatherHref, noteFromPiece } from "./gathered-notes";

type GatherProps = {
  pieceId: string;
  /** The essay's ideas, which the writer gathers for. */
  ideas: Idea[];
  tags: TagCount[];
  ticked: string[];
  /** Every note with a tag, by title, with its tags, so picking a tag lists its notes at once. */
  tagged: TaggedNote[];
  gathered: GatheredNote[];
  /** The source the writer gave each gathered note, by note id. */
  sources: Record<string, string>;
  /** The piece, for the middle of the stones. */
  centre: StoneNote;
  /** Links from the gathered notes to notes one step further. */
  farLinks: FarLink[];
};

const headingClass =
  "sticky top-bar z-10 -ms-8 -me-step-2 flex h-heading items-center gap-step-2 bg-background ps-8 pe-step-2 text-caption font-medium text-muted-foreground";

/**
 * Gather: what the essay has to work with. The writer's ideas, then the
 * primitives gathered for them, each opening its own page and leaving the
 * essay from its row. More are found on demand, in a finder the bar opens: by
 * title, under the writer's own tags, or by walking the stepping stones around
 * what is gathered. Hone suggests nothing here.
 */
export function Gather({
  pieceId,
  ideas,
  tags,
  ticked: tickedAtLoad,
  tagged,
  gathered,
  sources,
  centre,
  farLinks,
}: GatherProps) {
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
  const [send] = useState(() =>
    saveInOrder((retrying) =>
      showStatus(retrying ? { message: "Not saved yet. Retrying." } : null),
    ),
  );

  const gatheredIds = new Set(shown.map((note) => note.id));
  // The stones follow the list at once; the one gathered last sits first.
  const stones = layoutStones(
    centre,
    [...shown].reverse().map(({ id, title }) => ({ id, title })),
    farLinks,
  );

  // Nothing is asked of the server: the list follows the tags in the same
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
  async function save(
    action: () => Promise<{ error?: string }>,
    undo: () => void,
  ) {
    showStatus(null);
    setSaving((count) => count + 1);
    const result = await send(action);
    setSaving((count) => count - 1);
    if (result.error) {
      showStatus({ message: result.error, tone: "error" });
      undo();
    }
  }

  const add = (note: GatheredNote) => {
    if (gatheredIds.has(note.id)) return;
    setShown((notes) => [
      ...notes,
      { id: note.id, title: note.title, kind: note.kind },
    ]);
    void save(
      () => gatherNote(pieceId, note.id),
      () => setShown((notes) => notes.filter((one) => one.id !== note.id)),
    );
  };
  const remove = (id: string) => {
    const at = shown.findIndex((one) => one.id === id);
    const note = shown[at];
    if (!note) return;
    setShown((notes) => notes.filter((one) => one.id !== id));
    void save(
      () => removeGatheredNote(pieceId, id),
      () =>
        setShown((notes) =>
          notes.some((one) => one.id === id)
            ? notes
            : notes.toSpliced(at, 0, note),
        ),
    );
  };

  const tagName = new Map(tags.map((tag) => [tag.id, tag.name]));
  const tagsOf = new Map(tagged.map((note) => [note.id, note.tagIds]));
  const items: RowItem[] = shown.map((note) => ({
    id: note.id,
    href: noteFromPiece(note.id, pieceId, ticked),
    title: note.title,
    mark: markOf({ kind: note.kind }),
    kind: note.kind ? kindLabels[note.kind] : "Primitive",
    meta: sources[note.id],
    tags: (tagsOf.get(note.id) ?? []).flatMap((id) =>
      tagName.has(id) ? [{ id, name: tagName.get(id)! }] : [],
    ),
    removable: true,
  }));

  return (
    <>
      {ideas.length > 0 && (
        <section aria-labelledby="gather-ideas">
          <h2 id="gather-ideas" className={headingClass}>
            Ideas
            <span className="font-normal tabular-nums">{ideas.length}</span>
          </h2>
          <ul aria-labelledby="gather-ideas">
            {ideas.map((idea) => (
              <li
                key={idea.id}
                className="relative -ms-8 flex min-h-touch items-center ps-8 text-ui md:min-h-row"
              >
                <span
                  aria-hidden="true"
                  className="absolute start-step-2 flex size-mark items-center justify-center text-muted-foreground"
                >
                  <span className="size-1 rounded-full bg-current" />
                </span>
                <span className="min-w-0 py-step-1 text-pretty">
                  {idea.body}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {items.length ? (
        <Rows
          label="Gathered"
          sections={[{ id: "gathered", label: "Gathered", items }]}
          now={0}
          onRemove={(item) => remove(item.id)}
          removal={{
            label: "Remove",
            icon: <XIcon aria-hidden="true" strokeWidth={1.5} />,
          }}
        />
      ) : (
        <ListEmpty
          icon={<InboxIcon />}
          title="Nothing gathered yet"
          action={
            <Button type="button" onClick={() => showPanel(essayPanels.finder)}>
              Add primitives
            </Button>
          }
        >
          Pick anything that could be useful: by title, under a tag, or by
          walking the stones.
        </ListEmpty>
      )}
      <Finder
        pieceId={pieceId}
        tags={tags}
        ticked={ticked}
        onTick={tick}
        tagged={tagged}
        gatheredIds={gatheredIds}
        onAdd={add}
        onRemove={remove}
        stones={stones}
      />
    </>
  );
}

type Found = { query: string; notes: FoundNote[]; failed?: boolean };

const searchDelay = 150;

/**
 * The way to more primitives, opened from the bar and closed again: one field
 * that searches titles and narrows the writer's tags, the primitives under the
 * tags picked, and the stepping stones around what is gathered. A row adds its
 * primitive, or takes it back out; the finder stays open for the next.
 */
function Finder({
  pieceId,
  tags,
  ticked,
  onTick,
  tagged,
  gatheredIds,
  onAdd,
  onRemove,
  stones,
}: {
  pieceId: string;
  tags: TagCount[];
  ticked: string[];
  onTick: (tagId: string, on: boolean) => void;
  tagged: TaggedNote[];
  gatheredIds: Set<string>;
  onAdd: (note: GatheredNote) => void;
  onRemove: (id: string) => void;
  stones: Stones;
}) {
  const open = usePanel() === essayPanels.finder;
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found>({ query: "", notes: [] });
  const [walking, setWalking] = useState(false);
  const tagsId = useId();
  const notesId = useId();

  useEffect(() => () => showPanel(null), []);

  const typed = query.trim();
  useEffect(() => {
    if (!typed) return;
    let current = true;
    const timer = setTimeout(async () => {
      const search = await findNotes(typed).then(
        ({ notes }) => ({ query: typed, notes }),
        () => ({ query: typed, notes: [], failed: true }),
      );
      if (current) setFound(search);
    }, searchDelay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [typed]);

  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (text: string) =>
    words.every((word) => text.toLowerCase().includes(word));
  const shownTags = tags.filter(
    (tag) => !ticked.includes(tag.id) && matches(tag.name),
  );
  const underTags = tagged.filter(
    (note) =>
      note.tagIds.some((id) => ticked.includes(id)) && matches(note.title),
  );
  const byTitle =
    typed && found.query === typed
      ? found.notes.filter(
          (note) => !underTags.some((one) => one.id === note.id),
        )
      : [];
  const notes: FoundNote[] = [...underTags, ...byTitle];
  const searching = Boolean(typed) && found.query !== typed;
  const tagName = (id: string) => tags.find((tag) => tag.id === id)?.name ?? "";

  // A title alone seldom says which primitive it is: where each is from and
  // how it starts are asked for as it comes into the list, and kept.
  const [lines, setLines] = useState<Record<string, { source: string | null; line: string }>>({});
  const missing = open
    ? notes
        .filter((note) => note.line === undefined && !(note.id in lines))
        .slice(0, 60)
        .map((note) => note.id)
        .join(" ")
    : "";
  useEffect(() => {
    if (!missing) return;
    let current = true;
    const ids = missing.split(" ");
    void noteLines(ids).then(
      (got) => {
        // One that is gone is not asked for again.
        if (current) setLines((had) => ({ ...Object.fromEntries(ids.map((id) => [id, { source: null, line: "" }])), ...had, ...got }));
      },
      () => {},
    );
    return () => {
      current = false;
    };
  }, [missing]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => showPanel(next ? essayPanels.finder : null)}
    >
      <DialogContent variant="finder" showCloseButton={false}>
        <div data-finder="" className="contents" onKeyDown={moveThroughRows}>
          <div className="flex flex-col border-b md:px-step-4">
            <DialogTitle className="sr-only">Add primitives</DialogTitle>
            <DialogDescription className="sr-only">
              Search your primitives by title, pick a tag, or walk the stepping
              stones.
            </DialogDescription>
            <div className="flex items-center gap-step-2">
              <SearchIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground"
                strokeWidth={1.5}
              />
              <Input
                type="search"
                variant="finder"
                autoFocus
                aria-label="Search primitives and tags"
                placeholder="Search primitives and tags"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setWalking(false);
                }}
              />
              <Button
                type="button"
                variant="bar"
                size="bar-panel"
                aria-label="Stepping stones"
                aria-pressed={walking}
                data-set={walking || undefined}
                onClick={() => setWalking(!walking)}
              >
                <FootprintsIcon aria-hidden="true" strokeWidth={1.5} />
                <span className="max-md:hidden">Stones</span>
              </Button>
            </div>
            {ticked.length > 0 && (
              <ul
                aria-label="Tags picked"
                className="flex flex-wrap gap-step-1 pb-step-2"
              >
                {ticked.map((id) => (
                  <li key={id}>
                    <Button
                      type="button"
                      variant="secondary"
                      size="tap"
                      aria-label={`Stop looking under ${tagName(id)}`}
                      onClick={() => onTick(id, false)}
                    >
                      {tagName(id)}
                      <XIcon
                        aria-hidden="true"
                        data-icon="inline-end"
                        strokeWidth={1.5}
                      />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div
            className="flex min-h-0 flex-col gap-step-4 overflow-y-auto overscroll-contain py-step-2 md:px-step-2"
          >
            {walking ? (
              <section
                aria-label="Stepping stones"
                className="flex flex-col gap-step-3 px-step-2 py-step-2"
              >
                {stones.near.length === 0 ? (
                  <p className="text-ui text-muted-foreground text-pretty">
                    Add a primitive and the stones appear around the atomic
                    essay.
                  </p>
                ) : (
                  <>
                    <StoneMap
                      stones={stones}
                      label="Map around this atomic essay"
                      centreLabel="This atomic essay"
                      nearLabel="Gathered for this atomic essay"
                      hrefFor={(id) => noteFromPiece(id, pieceId, ticked)}
                    />
                    {(stones.moreNear > 0 || stones.moreFar > 0) && (
                      <p className="flex flex-wrap gap-x-step-3 text-caption text-muted-foreground text-pretty">
                        {stones.moreNear > 0 && (
                          <span>+{stones.moreNear} more gathered</span>
                        )}
                        {stones.moreFar > 0 && (
                          <span>+{stones.moreFar} more one step further</span>
                        )}
                      </p>
                    )}
                  </>
                )}
              </section>
            ) : (
              <>
                {(notes.length > 0 || ticked.length > 0 || typed) && (
                  <section aria-labelledby={notesId}>
                    <h3
                      id={notesId}
                      className="flex h-heading items-center gap-step-2 px-step-2 text-caption font-medium text-muted-foreground"
                    >
                      Primitives
                      {notes.length > 0 && (
                        <span className="font-normal tabular-nums">
                          {notes.length}
                        </span>
                      )}
                    </h3>
                    {notes.length ? (
                      <ul aria-labelledby={notesId}>
                        {notes.map((note) => {
                          const added = gatheredIds.has(note.id);
                          return (
                            <li key={note.id}>
                              <Button
                                type="button"
                                data-finder-row=""
                                variant="option"
                                size="found"
                                aria-pressed={added}
                                aria-label={`${added ? "Remove" : "Add"} ${note.title}`}
                                onClick={() =>
                                  added ? onRemove(note.id) : onAdd(note)
                                }
                              >
                                <FoundPrimitive note={{ ...lines[note.id], ...note }} />
                                {added ? (
                                  <span className="flex shrink-0 items-center gap-step-1 text-caption text-muted-foreground">
                                    <CheckIcon
                                      aria-hidden="true"
                                      strokeWidth={1.5}
                                    />
                                    Added
                                  </span>
                                ) : (
                                  <PlusIcon
                                    aria-hidden="true"
                                    className="text-muted-foreground"
                                    strokeWidth={1.5}
                                  />
                                )}
                              </Button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="px-step-2 py-step-2 text-ui text-muted-foreground text-pretty">
                        {searching
                          ? "Searching…"
                          : found.failed && typed
                            ? "The search didn’t work. Try again."
                            : "No primitives match."}
                      </p>
                    )}
                  </section>
                )}
                {shownTags.length > 0 && (
                  <section aria-labelledby={tagsId}>
                    <h3
                      id={tagsId}
                      className="flex h-heading items-center gap-step-2 px-step-2 text-caption font-medium text-muted-foreground"
                    >
                      Tags
                      <span className="font-normal tabular-nums">
                        {shownTags.length}
                      </span>
                    </h3>
                    <ul
                      aria-labelledby={tagsId}
                      className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3"
                    >
                      {shownTags.map((tag) => (
                        <li key={tag.id} className="min-w-0">
                          <Button
                            type="button"
                            data-finder-row=""
                            variant="option"
                            size="option"
                            aria-label={`${tag.name}, ${tag.noteCount} ${tag.noteCount === 1 ? "primitive" : "primitives"}`}
                            className="items-center"
                            onClick={() => {
                              onTick(tag.id, true);
                              setQuery("");
                            }}
                          >
                            <span className="min-w-0 truncate">{tag.name}</span>
                            <span className="shrink-0 text-caption text-muted-foreground tabular-nums">
                              {tag.noteCount}
                            </span>
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {!tags.length && !typed && (
                  <p className="px-step-2 py-step-2 text-ui text-muted-foreground text-pretty">
                    Type a few words of a primitive’s title.
                  </p>
                )}
              </>
            )}
          </div>

          <div className="flex items-center justify-between gap-step-3 border-t py-step-2 md:px-step-4">
            <p
              aria-live="polite"
              className="text-caption text-muted-foreground tabular-nums"
            >
              {gatheredIds.size} gathered
            </p>
            <DialogClose
              render={<Button type="button" variant="outline" size="tap" />}
            >
              Done
            </DialogClose>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
