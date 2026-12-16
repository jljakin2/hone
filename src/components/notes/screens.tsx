import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { MarkPlace } from "@/components/app-frame/place";
import { InboxCard } from "@/components/inbox/screens";
import { DeleteNote } from "@/components/notes/delete-note";
import { NoteEditor } from "@/components/notes/note-editor";
import { NoteFilters } from "@/components/notes/note-filters";
import { NoteList } from "@/components/notes/note-list";
import { SteppingStones } from "@/components/notes/stepping-stones";
import { TagPicker } from "@/components/notes/tag-picker";
import { TieItBack } from "@/components/notes/tie-it-back";
import { gatherHref } from "@/components/pieces/gathered-notes";
import { Skeleton } from "@/components/ui/skeleton";
import { deleteNote, updateNote } from "@/lib/notes/actions";
import { isKind } from "@/lib/notes/kinds";
import { noteLabel } from "@/lib/notes/label";
import { isUuid, param } from "@/lib/notes/note-input";
import {
  getLinkedNotes,
  getLinksFrom,
  getNote,
  listNotes,
  listTags,
} from "@/lib/notes/queries";
import { layoutStones, nearMax } from "@/lib/notes/stones";
import { getPieceClaim } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";

// The data-reading parts of the note screens. Each page wraps one in Suspense.

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function Notecards({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const kind = param(params.kind);
  const tagId = param(params.tag);

  const supabase = await createClient();
  const tags = await listTags(supabase);
  const current = {
    kind: isKind(kind) ? kind : undefined,
    // A tag that is not one of the writer's, or no longer exists, is no filter.
    tagId: tags.some((tag) => tag.id === tagId) ? tagId : undefined,
    search: param(params.q),
  };
  const notes = await listNotes(supabase, { section: "notecards", ...current });
  const filtered = Boolean(current.kind || current.tagId || current.search);

  return (
    <div className="flex flex-col gap-3">
      <NoteFilters tags={tags} current={current} focusSearch={"search" in params} />
      <NoteList
        notes={notes}
        empty={
          filtered
            ? "No notes match."
            : "No notes yet. File a capture from the inbox."
        }
      />
    </div>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

// A note opened from a piece leads back to it. Kept apart from the note itself,
// which must not depend on the query string.
export async function BackToPiece({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const query = await searchParams;
  const fromPiece = param(query.piece);
  if (!isUuid(fromPiece)) return null;
  const supabase = await createClient();
  const piece = await getPieceClaim(supabase, fromPiece.toLowerCase());
  if (!piece) return null;
  return (
    <p className="mb-6 flex min-w-0 items-center gap-2 text-sm text-pretty">
      <Link
        href={
          param(query.step) === "gather"
            ? gatherHref(piece.id, [query.tag ?? []].flat().filter(isUuid))
            : param(query.step) === "arrange" || param(query.step) === "write"
              ? `/pieces/${piece.id}/${param(query.step)}`
              : `/pieces/${piece.id}`
        }
        className="flex shrink-0 items-center gap-1.5 rounded-md font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        Back to the piece
      </Link>
      {piece.claim && (
        <span className="truncate text-muted-foreground">{piece.claim}</span>
      )}
    </p>
  );
}

export async function NoteScreen({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const raw = (await params).id;
  if (!isUuid(raw)) notFound();
  // Ids from the database are lower case, and links are matched against them.
  const id = raw.toLowerCase();

  const supabase = await createClient();
  const [note, tags, linked] = await Promise.all([
    getNote(supabase, id),
    listTags(supabase),
    getLinkedNotes(supabase, id),
  ]);
  if (!note) notFound();
  const farLinks = await getLinksFrom(
    supabase,
    linked.slice(0, nearMax).map((other) => other.id),
  );
  const stones = layoutStones(
    { id: note.id, title: noteLabel(note) },
    linked,
    farLinks,
  );

  // Beside the note on a wide screen; under it on a narrow one.
  return (
    <div
      className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]"
    >
      <div className="flex min-w-0 flex-col gap-6">
        {/* The sidebar marks the place the note is filed under. */}
        <MarkPlace place={note.inInbox ? "inbox" : "notecards"} />
        <h1 className="sr-only">{noteLabel(note)}</h1>
        {/* A capture keeps the inbox's way of writing until it is filed. */}
        {note.inInbox ? (
          <InboxCard id={note.id} />
        ) : (
          <NoteEditor
            // Another note's id means another note: start the form afresh.
            key={note.id}
            note={note}
            action={updateNote.bind(null, note.id)}
            properties={
              <>
                <dt className="text-muted-foreground">Added</dt>
                <dd>
                  <time dateTime={note.createdAt}>
                    {dateFormat.format(new Date(note.createdAt))}
                  </time>
                </dd>
                <dt
                  id="note-tags-label"
                  className="self-start pt-1.5 text-muted-foreground"
                >
                  Tags
                </dt>
                <dd>
                  <TagPicker
                    noteId={note.id}
                    noteTags={note.tags}
                    allTags={tags}
                    labelledBy="note-tags-label"
                  />
                </dd>
              </>
            }
            footer={
              <DeleteNote
                title={note.title}
                action={deleteNote.bind(
                  null,
                  note.id,
                  note.inInbox ? "/inbox" : "/notecards",
                )}
              />
            }
          />
        )}
        <TieItBack key={note.id} noteId={note.id} linked={linked} />
      </div>
      <div className="lg:sticky lg:top-6 lg:self-start">
        <SteppingStones stones={stones} />
      </div>
    </div>
  );
}

export function NoteSkeleton() {
  return (
    <div
      className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]"
      aria-hidden="true"
    >
      <div className="flex flex-col gap-6">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
      <Skeleton className="mx-auto aspect-square w-full max-w-sm" />
    </div>
  );
}
