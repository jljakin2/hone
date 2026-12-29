"use client";

import { PlusIcon, UnlinkIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";

import { kindLabels } from "@/lib/notes/kinds";
import { iconName, KindIcon } from "@/components/shell/icons";
import { linkActions, WithMenu } from "@/components/shell/menu";
import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { aboutToMove, expectOn, useMoves } from "@/lib/motion";
import { findNotesForPiece, findNotesToLink, linkNotes, unlinkNotes, type LinkMade, type LinkResult } from "@/lib/notes/actions";
import type { Thing } from "@/lib/notes/kinds";
import type { StoneNote } from "@/lib/notes/stones";
import { linkPiece, unlinkPiece } from "@/lib/pieces/actions";

import { LinkSprig } from "./link-sprig";
import { offerUnlinkUndo } from "./note-delete";
import { Picker } from "./picker";
import { stonesOf } from "./stone-map";
import { useSuggestAsIGo } from "./suggest-as-i-go";
import { SuggestedLinks } from "./suggested-links";

type Change = { add: StoneNote } | { remove: string };

type Search = { query: string; notes: StoneNote[]; failed?: boolean };

function applyChange(linked: StoneNote[], change: Change) {
  if ("add" in change) return linked.some((note) => note.id === change.add.id) ? linked : [change.add, ...linked];
  return linked.filter((note) => note.id !== change.remove);
}

const searchDelay = 150;

const ofNote = { find: (id: string, typed: string) => findNotesToLink(id, typed), link: (id: string, other: string, made?: LinkMade) => linkNotes(id, other, false, made), unlink: (id: string, other: string) => unlinkNotes(id, other) };
const ofPiece = { find: (id: string, typed: string) => findNotesForPiece(id, typed), link: (id: string, other: string, made?: LinkMade) => linkPiece(id, other, made), unlink: (id: string, other: string) => unlinkPiece(id, other) };

const stoneIcon = (note: StoneNote) => iconName(note.sourceType ?? (note.kind && kindLabels[note.kind]));

/**
 * In the details: what this is linked to. Every linked primitive by title,
 * each with its own Unlink, and "Link a primitive…", which finds the writer's own notes as they
 * type. Picking one links it, and it shows at once. Only the writer links.
 */
export function Links({
  noteId,
  linked,
  thing,
  arrived,
  piece,
}: {
  noteId: string;
  linked: StoneNote[];
  thing: Thing;
  /** Opened from "Not linked yet": its suggestions are asked for if the writer has said to as they go. */
  arrived?: boolean;
  /** `noteId` is an essay written in Hone. Hone looks for suggestions from a note only, so it offers none here. */
  piece?: boolean;
}) {
  const ways = piece ? ofPiece : ofNote;
  const asIGo = useSuggestAsIGo();
  const [shown, change] = useOptimistic(linked, applyChange);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The last search that came back, and what it was for.
  const [found, setFound] = useState<Search>({ query: "", notes: [] });
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();
  const section = useRef<HTMLElement>(null);
  useMoves(section);
  const headingId = useId();
  const errorId = useId();

  const typed = query.trim();
  const results = found.query === typed ? found.notes.filter((note) => !shown.some((one) => one.id === note.id)) : [];
  useEffect(() => {
    if (!typed) return;
    let current = true;
    const timer = setTimeout(async () => {
      const search = await ways.find(noteId, typed).then(
        ({ notes }) => ({ query: typed, notes }),
        () => ({ query: typed, notes: [], failed: true }),
      );
      if (current) setFound(search);
    }, searchDelay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [noteId, typed, ways]);

  function emptyText() {
    if (!typed) return "Type a few words of its title.";
    if (found.query !== typed) return "Searching…";
    return found.failed ? "The search didn't work. Try again." : "No other primitives match.";
  }

  /** Shows the change at once and saves it. Says whether it was saved. */
  function save(step: Change, action: () => Promise<LinkResult>): Promise<boolean> {
    setError(undefined);
    aboutToMove();
    if ("add" in step) expectOn(stonesOf(noteId));
    return new Promise((done) => {
      startTransition(async () => {
        change(step);
        const result = await action().catch((): LinkResult => ({ error: "That didn't save. Try again." }));
        if (result.error) setError(result.error);
        done(!result.error);
      });
    });
  }

  async function unlink(note: StoneNote) {
    let made: LinkMade | undefined;
    const done = await save({ remove: note.id }, async () => {
      const result = await ways.unlink(noteId, note.id);
      made = result.made;
      return result;
    });
    if (done) offerBack(note, made);
  }

  /** The Undo of an unlink puts the link back as it was made, and is offered again if that does not save. */
  function offerBack(note: StoneNote, made?: LinkMade) {
    offerUnlinkUndo(note.title, () => {
      void save({ add: note }, () => ways.link(noteId, note.id, made)).then((done) => {
        if (!done) offerBack(note, made);
      });
    });
  }

  return (
    <section ref={section} aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="flex items-baseline gap-2 text-sm font-medium">
        <KindIcon name="link" className="self-center" />
        Linked
        {shown.length > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{shown.length}</span>}
        <LinkSprig links={shown.length} />
      </h3>
      {shown.length > 0 ? (
        <ul aria-label="Linked primitives" className="flex flex-col">
          {shown.map((note) => (
            <WithMenu
              key={note.id}
              label={`More for ${note.title}`}
              groups={[
                linkActions(`/notes/${note.id}`),
                [{ id: "unlink", label: "Unlink", icon: <UnlinkIcon aria-hidden="true" />, removes: true, onSelect: () => void unlink(note) }],
              ]}
            >
              <li data-moves="" className="group/reveal relative -mx-step-2 flex items-center rounded-md hover:bg-muted/60 md:-mx-step-5">
                <Link
                  href={`/notes/${note.id}`}
                  title={note.title}
                  className="flex min-w-0 flex-1 items-center gap-step-2 rounded-md py-step-2 ps-step-2 pe-9 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-md:py-step-3 md:px-step-5"
                >
                  <KindIcon name={stoneIcon(note)} />
                  <span className="min-w-0 truncate">{note.title}</span>
                </Link>
                <Button
                  variant="muted"
                  size="icon-xs"
                  reveal
                  thumb
                  aria-label={`Unlink ${note.title}`}
                  onClick={() => unlink(note)}
                  className="absolute end-0 max-md:end-step-1 max-md:size-8"
                >
                  <XIcon />
                </Button>
              </li>
            </WithMenu>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-pretty text-muted-foreground">Nothing is linked to this {thing} yet.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Picker
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setQuery("");
          }}
          title="Link a primitive"
          className="w-88"
          trigger={
            <Button variant="outline" size="sm" aria-describedby={error ? errorId : undefined} className="max-md:h-11">
              <PlusIcon data-icon="inline-start" aria-hidden="true" />
              Link a primitive…
            </Button>
          }
        >
          <Command shouldFilter={false} label="Link a primitive" className="min-h-0 flex-1">
            <CommandInput value={query} onValueChange={setQuery} placeholder="Find one of your primitives…" />
            <CommandList className="max-md:max-h-none max-md:flex-1">
              {results.length > 0 ? (
                <CommandGroup>
                  {results.map((note) => (
                    <CommandItem
                      key={note.id}
                      value={note.id}
                      onSelect={() => {
                        save({ add: note }, () => ways.link(noteId, note.id));
                        setQuery("");
                        setOpen(false);
                      }}
                    >
                      <KindIcon name={stoneIcon(note)} />
                      <span className="min-w-0 flex-1 truncate" title={note.title}>
                        {note.title}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : (
                <p role="status" className="px-step-3 py-step-5 text-center text-sm text-muted-foreground">
                  {emptyText()}
                </p>
              )}
            </CommandList>
          </Command>
        </Picker>
        {!piece && (
          <SuggestedLinks
          noteId={noteId}
          thing={thing}
          linked={shown}
          asked={arrived && asIGo}
          waits={arrived}
          onAdd={({ id, title }) => save({ add: { id, title } }, () => ways.link(noteId, id))}
          />
        )}
        {error && (
          <p id={errorId} role="alert" className="basis-full text-sm text-pretty text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
