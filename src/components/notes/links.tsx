"use client";

import { PlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { createContext, useEffect, useId, useOptimistic, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { findNotesToLink, linkNotes, unlinkNotes, type LinkResult } from "@/lib/notes/actions";
import type { Thing } from "@/lib/notes/kinds";
import type { StoneNote } from "@/lib/notes/stones";
import { cn } from "@/lib/utils";

import { Picker } from "./picker";
import { SuggestedLinks } from "./suggested-links";

type Change = { add: StoneNote } | { remove: string };

const narrowHidden = "@max-[34.5rem]/links:hidden";

/**
 * For the map inside the list: where the panel is too narrow for the map, its
 * stones are drawn as an outline that says every linked note by name, so the
 * outline takes the list's place and each of its rows takes the list's Unlink.
 */
export const UnlinkContext = createContext<{ linked: (id: string) => boolean; unlink: (note: StoneNote) => void } | null>(null);

type Search = { query: string; notes: StoneNote[]; failed?: boolean };

function applyChange(linked: StoneNote[], change: Change) {
  if ("add" in change) return linked.some((note) => note.id === change.add.id) ? linked : [change.add, ...linked];
  return linked.filter((note) => note.id !== change.remove);
}

const searchDelay = 150;

/**
 * In the details: what this is linked to. The map of what is nearby comes in
 * as `children`; under it every linked primitive by title, each with its own
 * Unlink, and "Link a primitive…", which finds the writer's own notes as they
 * type. Picking one links it, and it shows at once. Only the writer links.
 */
export function Links({
  noteId,
  linked,
  thing,
  arrived,
  children,
}: {
  noteId: string;
  linked: StoneNote[];
  thing: Thing;
  /** Opened from "Not linked yet": its suggestions are there without being asked for. */
  arrived?: boolean;
  /** The map, when there is something to draw. */
  children?: React.ReactNode;
}) {
  const [shown, change] = useOptimistic(linked, applyChange);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The last search that came back, and what it was for.
  const [found, setFound] = useState<Search>({ query: "", notes: [] });
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();
  const headingId = useId();
  const errorId = useId();

  const typed = query.trim();
  const results = found.query === typed ? found.notes.filter((note) => !shown.some((one) => one.id === note.id)) : [];
  useEffect(() => {
    if (!typed) return;
    let current = true;
    const timer = setTimeout(async () => {
      const search = await findNotesToLink(noteId, typed).then(
        ({ notes }) => ({ query: typed, notes }),
        () => ({ query: typed, notes: [], failed: true }),
      );
      if (current) setFound(search);
    }, searchDelay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [noteId, typed]);

  function emptyText() {
    if (!typed) return "Type a few words of its title.";
    if (found.query !== typed) return "Searching…";
    return found.failed ? "The search didn't work. Try again." : "No other primitives match.";
  }

  /** Shows the change at once and saves it. Says whether it was saved. */
  function save(step: Change, action: () => Promise<LinkResult>): Promise<boolean> {
    setError(undefined);
    return new Promise((done) => {
      startTransition(async () => {
        change(step);
        const result = await action().catch((): LinkResult => ({ error: "That didn't save. Try again." }));
        if (result.error) setError(result.error);
        done(!result.error);
      });
    });
  }

  const pending = shown.filter((note) => !linked.some((one) => one.id === note.id));
  const unlink = (note: StoneNote) => save({ remove: note.id }, () => unlinkNotes(noteId, note.id));

  return (
    <section aria-labelledby={headingId} className="@container/links flex flex-col gap-3">
      <h3 id={headingId} className="flex items-baseline gap-2 text-sm font-medium">
        Links
        {shown.length > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{shown.length}</span>}
      </h3>
      <UnlinkContext value={{ linked: (id) => shown.some((note) => note.id === id), unlink }}>{children}</UnlinkContext>
      {shown.length > 0 ? (
        // Beside a map, the list. Under an outline, which already names each one, it would say them twice:
        // there it shows only one just linked, which the outline does not have until the server answers.
        <ul aria-label="Linked primitives" className={cn("-mx-2 flex flex-col", children && !pending.length && narrowHidden)}>
          {shown.map((note) => (
            <li
              key={note.id}
              className={cn(
                "group/reveal relative flex items-center rounded-md hover:bg-muted/60",
                children && linked.some((one) => one.id === note.id) && narrowHidden,
              )}
            >
              <Link
                href={`/notes/${note.id}`}
                title={note.title}
                className="min-w-0 flex-1 truncate rounded-md py-1.5 ps-2 pe-9 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-md:py-2.5"
              >
                {note.title}
              </Link>
              <Button
                variant="muted"
                size="icon-xs"
                reveal
                thumb
                aria-label={`Unlink ${note.title}`}
                onClick={() => unlink(note)}
                className="absolute end-1.5 max-md:size-8"
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-pretty text-muted-foreground">
          Nothing is linked to this {thing} yet. Link it to a primitive it builds on or argues with, and the two show here as stepping stones.
        </p>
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
                        save({ add: note }, () => linkNotes(noteId, note.id));
                        setQuery("");
                        setOpen(false);
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate" title={note.title}>
                        {note.title}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : (
                <p role="status" className="px-3 py-5 text-center text-sm text-muted-foreground">
                  {emptyText()}
                </p>
              )}
            </CommandList>
          </Command>
        </Picker>
        <SuggestedLinks
          noteId={noteId}
          thing={thing}
          linked={shown}
          savedLinks={linked.length}
          arrived={arrived}
          onAdd={({ id, title }) => save({ add: { id, title } }, () => linkNotes(noteId, id))}
        />
        {error && (
          <p id={errorId} role="alert" className="basis-full text-sm text-pretty text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
