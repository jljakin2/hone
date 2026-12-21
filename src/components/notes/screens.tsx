import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { io } from "next/cache";
import { notFound } from "next/navigation";

import { MarkPlace } from "@/components/app-frame/place";
import { InboxCard } from "@/components/inbox/screens";
import { NoteEditor } from "@/components/notes/note-editor";
import { NoteShell } from "@/components/notes/note-shell";
import { LooseEnds } from "@/components/notes/loose-ends";
import { NoteFilters } from "@/components/notes/note-filters";
import { NoteList } from "@/components/notes/note-list";
import { nearbyColumn, nearbyGrid } from "@/components/notes/nearby-layout";
import { SteppingStones } from "@/components/notes/stepping-stones";
import { TagPicker } from "@/components/notes/tag-picker";
import { TieItBack } from "@/components/notes/tie-it-back";
import { UsedIn } from "@/components/notes/used-in";
import { gatherHref } from "@/components/pieces/gathered-notes";
import { isKind, kinds } from "@/lib/notes/kinds";
import { noteLabel } from "@/lib/notes/label";
import { isUuid, looseEndsParam, param } from "@/lib/notes/note-input";
import {
  getLinkedNotes,
  getLinksFrom,
  getNote,
  listNotes,
  listSources,
  listTags,
} from "@/lib/notes/queries";
import { layoutStones, nearMax } from "@/lib/notes/stones";
import { untouchedFor } from "@/lib/notes/untouched";
import { getPieceClaim, listEssaysUsing } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";
import { workspaceId } from "@/lib/supabase/signed-in";
import { embedsOnOpen, embedTargetsIn } from "@/lib/vault/embeds";
import { cn } from "@/lib/utils";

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
    looseEnds: param(params.show) === looseEndsParam,
  };
  const notes = await listNotes(supabase, { section: "notecards", ...current });
  const filtered = Boolean(current.kind || current.tagId || current.search);
  const filters = <NoteFilters tags={tags} current={current} focusSearch={"search" in params} />;

  if (current.looseEnds) {
    // How long each note has sat is worked out fresh for every visit.
    await io();
    return (
      <div className="flex flex-col gap-3">
        {filters}
        {notes.length > 0 ? (
          <LooseEnds notes={notes.map((note) => ({ ...note, untouched: untouchedFor(note.updatedAt) }))} />
        ) : (
          <p className="px-3 py-8 text-sm text-pretty text-muted-foreground">
            {filtered ? "No loose ends match." : "No loose ends. Every note is tied to another or used in an essay."}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {filters}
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
  const [note, tags, linked, essays, sources] = await Promise.all([
    getNote(supabase, id),
    listTags(supabase),
    getLinkedNotes(supabase, id),
    listEssaysUsing(supabase, id),
    listSources(supabase),
  ]);
  if (!note) notFound();
  const [farLinks, opened] = await Promise.all([
    getLinksFrom(
      supabase,
      linked.slice(0, nearMax).map((other) => other.id),
    ),
    // A filed note's images come with it, so the editor draws them from its first paint. A capture's come with its card.
    !note.inInbox && embedTargetsIn(note.body).length
      ? workspaceId(supabase)
          .then((workspace) => embedsOnOpen(supabase, workspace, note.sourcePath, note.body))
          .catch(() => null)
      : null,
  ]);
  const stones = layoutStones(
    { id: note.id, title: noteLabel(note) },
    linked,
    farLinks,
    essays.map((essay) => ({ id: essay.id, title: essay.claim || "No claim yet" })),
  );

  const tie = (
    <div className="flex flex-col gap-6">
      <TieItBack key={note.id} noteId={note.id} linked={linked} />
      <UsedIn essays={essays} />
    </div>
  );
  const marked = <MarkPlace place={note.inInbox ? "inbox" : "notecards"} />;

  // A capture keeps the inbox's way of writing until it is filed.
  if (note.inInbox) {
    return (
      <div className="@container">
        <div className={nearbyGrid}>
          <div className="flex min-w-0 flex-col gap-6">
            {marked}
            <h1 className="sr-only">{noteLabel(note)}</h1>
            <InboxCard id={note.id} />
            {tie}
          </div>
          <div className={nearbyColumn}>
            <SteppingStones stones={stones} />
          </div>
        </div>
      </div>
    );
  }

  // The words first, at reading width; what is nearby beside them where the
  // whole map fits there too, and after them where it does not.
  return (
    <NoteShell key={note.id} noteId={note.id}>
      <div className="@container">
        <div className={nearbyGrid}>
          <div className="flex min-w-0 max-w-measure flex-col gap-10 text-reading">
            {marked}
            <h1 className="sr-only">{noteLabel(note)}</h1>
            <NoteEditor
              key={note.id}
              note={{
                id: note.id,
                title: note.title,
                // A filed note always has a kind; the database checks it.
                kind: note.kind ?? kinds[0],
                source: note.source ?? "",
                sourcePage: note.sourcePage ?? "",
                body: note.body,
                createdAt: note.createdAt,
                sourcePath: note.sourcePath,
              }}
              opened={opened}
              sources={sources}
            />
            {tie}
          </div>
          <aside aria-label="Nearby" className={cn("gap-8", nearbyColumn)}>
            <SteppingStones stones={stones} />
            <section
              aria-labelledby="note-tags-label"
              className="flex flex-col gap-2"
            >
              <h2 id="note-tags-label" className="text-sm font-medium">
                Tags
              </h2>
              <TagPicker
                noteId={note.id}
                noteTags={note.tags}
                allTags={tags}
                labelledBy="note-tags-label"
              />
            </section>
          </aside>
        </div>
      </div>
    </NoteShell>
  );
}
