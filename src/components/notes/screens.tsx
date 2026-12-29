import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { MarkPlace } from "@/components/app-frame/place";
import { ReadView } from "@/components/editor/formatted";
import { InboxCard } from "@/components/inbox/screens";
import { NoteEditor } from "@/components/notes/note-editor";
import { NoteShell } from "@/components/notes/note-shell";
import { LooseEnds } from "@/components/notes/loose-ends";
import { ChipLinks } from "@/components/notes/chip-links";
import { FromSource } from "@/components/notes/from-source";
import { NoteFilters } from "@/components/notes/note-filters";
import { NoteList } from "@/components/notes/note-list";
import { SourceGroup } from "@/components/notes/source-group";
import { SteppingStones } from "@/components/notes/stepping-stones";
import { Links } from "@/components/notes/links";
import { NotePage } from "@/components/notes/note-page";
import { TagSection } from "@/components/notes/note-tags";
import { PageSuggestions } from "@/components/notes/page-suggestions";
import { StepThrough } from "@/components/notes/step-through";
import { UsedIn } from "@/components/notes/used-in";
import { gatherHref } from "@/components/pieces/gathered-notes";
import { kindPlurals, kinds, primitiveKinds, sourceTypeLabels, sourceTypes, thingOf, type Kind } from "@/lib/notes/kinds";
import { noteLabel } from "@/lib/notes/label";
import { listNotLinkedIds } from "@/lib/notes/not-linked";
import { linkKeysIn } from "@/lib/notes/wikilinks";
import { splitScaffold } from "@/lib/vault/scaffold";
import { isUuid, looseEndsParam, notLinked, param } from "@/lib/notes/note-input";
import {
  getLinkedNotes,
  getLinksFrom,
  getNote,
  resolveNoteLinks,
  getTagged,
  listFromSource,
  listNotes,
  listSources,
  listTags,
  listTagsWithCounts,
} from "@/lib/notes/queries";
import { layoutStones, nearMax } from "@/lib/notes/stones";
import { untouchedFor } from "@/lib/notes/untouched";
import { getPieceClaim, listEssaysUsing } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";
import { workspaceId } from "@/lib/supabase/signed-in";
import { embedsOnOpen, embedTargetsIn } from "@/lib/vault/embeds";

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
    // Any other kind, such as an atomic essay, has a section of its own.
    kind: primitiveKinds.find((one) => one === kind),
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
            {filtered ? "No loose ends match." : "No loose ends. Every primitive is tied to another or used in an atomic essay."}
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
            ? "No primitives match."
            : "No primitives yet. File a capture from the inbox."
        }
      />
    </div>
  );
}

/** A tag's page: everything under it, with a chip for each kind of thing there. */
export async function TagScreen({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const id = (await params).id.toLowerCase();
  if (!isUuid(id)) notFound();
  const tagged = await getTagged(await createClient(), id);
  if (!tagged) notFound();

  const { tag, notes } = tagged;
  const shelf = (note: (typeof notes)[number]) => (note.inInbox ? "inbox" : note.kind);
  const labels: [Kind | "inbox", string][] = [
    ...[...kinds, "source" as const].map((kind): [Kind, string] => [kind, kindPlurals[kind]]),
    ["inbox", "In the inbox"],
  ];
  const chips = labels
    .map(([value, label]) => ({ value, label, count: notes.filter((note) => shelf(note) === value).length }))
    .filter((chip) => chip.count > 0);
  const asked = param((await searchParams).kind);
  const current = chips.find((chip) => chip.value === asked)?.value;

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight text-balance wrap-anywhere">#{tag.name}</h1>
      <div className="flex flex-col gap-3">
        <ChipLinks label="Kinds" name="kind" path={`/tags/${tag.id}`} total={notes.length} chips={chips} current={current} />
        <NoteList
          label={`Tagged #${tag.name}`}
          notes={current ? notes.filter((note) => shelf(note) === current) : notes}
          empty="Nothing has this tag yet."
        />
      </div>
    </>
  );
}

/** Every source, under a heading for each type, with a chip to see one type alone. */
export async function Sources({ searchParams }: { searchParams: SearchParams }) {
  const sources = await listSources(await createClient());
  if (!sources.length) {
    return (
      <p className="px-3 py-8 text-sm text-pretty text-muted-foreground">
        No sources yet. The files in your vault’s Source folder come in here.
      </p>
    );
  }

  const groups = [...sourceTypes.map((type) => ({ type, label: sourceTypeLabels[type].many })), { type: null, label: "Other sources" }]
    .map(({ type, label }) => ({ value: type ?? "other", label, sources: sources.filter((source) => source.type === type) }))
    .filter((group) => group.sources.length > 0);
  const asked = param((await searchParams).type);
  const current = groups.find((group) => group.value === asked)?.value;

  return (
    <div className="flex flex-col gap-6">
      <ChipLinks
        label="Types"
        name="type"
        path="/sources"
        total={sources.length}
        chips={groups.map(({ value, label, sources }) => ({ value, label, count: sources.length }))}
        current={current}
      />
      {groups
        .filter((group) => !current || group.value === current)
        .map(({ value, label, sources }) => (
          <SourceGroup key={value} id={`sources-${value}`} label={label} sources={sources} />
        ))}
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
    <p className="flex min-h-11 min-w-0 items-center gap-2 border-b px-4 text-sm text-pretty">
      <Link
        href={
          param(query.step) === "gather"
            ? gatherHref(piece.id, [query.tag ?? []].flat().filter(isUuid))
            : param(query.step) === "arrange" || param(query.step) === "write"
              ? `/pieces/${piece.id}/${param(query.step)}`
              : `/pieces/${piece.id}`
        }
        className="flex shrink-0 items-center gap-step-2 rounded-md font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        Back to the atomic essay
      </Link>
      {piece.claim && (
        <span className="truncate text-muted-foreground">{piece.claim}</span>
      )}
    </p>
  );
}

const places = { capture: "inbox", source: "sources", primitive: "notecards", "atomic essay": "essays" } as const;

/** The steps to the other primitives with no links, read apart so the note never waits for them, nor goes with them if they cannot be read. */
async function Steps({ noteId }: { noteId: string }) {
  const unlinked = await listNotLinkedIds(await createClient()).catch(() => null);
  return unlinked && <StepThrough noteId={noteId} unlinked={unlinked} />;
}

export async function NoteScreen({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const raw = (await params).id;
  if (!isUuid(raw)) notFound();
  // Ids from the database are lower case, and links are matched against them.
  const id = raw.toLowerCase();

  const supabase = await createClient();
  const [note, tags, linked, essays, sources] = await Promise.all([
    getNote(supabase, id),
    listTagsWithCounts(supabase),
    getLinkedNotes(supabase, id),
    listEssaysUsing(supabase, id),
    listSources(supabase),
  ]);
  if (!note) notFound();
  const [farLinks, fromSource, opened] = await Promise.all([
    getLinksFrom(
      supabase,
      linked.slice(0, nearMax).map((other) => other.id),
    ),
    note.kind === "source" ? listFromSource(supabase, id) : null,
    // A filed note's images come with it, so the editor draws them from its first paint. A capture's come with its card.
    !note.inInbox && embedTargetsIn(note.body).length
      ? workspaceId(supabase)
          .then((workspace) => embedsOnOpen(supabase, workspace, note.sourcePath, note.body))
          .catch(() => null)
      : null,
  ]);
  // Its source is named under its title, and a source's primitives have their own list: neither is said twice, in the list or on the map.
  const listed = linked.filter((other) => other.id !== note.sourceId && !fromSource?.some((one) => one.id === other.id));
  const stones = layoutStones(
    { id: note.id, title: noteLabel(note) },
    listed,
    farLinks,
    essays.map((essay) => ({ id: essay.id, title: essay.claim || "No claim yet" })),
  );

  const thing = thingOf(note.kind, note.inInbox);
  const arrived = thing === "primitive" && param((await searchParams).from) === notLinked.from;
  // Beside the words: what is near this, the writer's tags, then what it is linked to.
  const details = (
    <>
      {(listed.length > 0 || essays.length > 0) && <SteppingStones key={`stones-${note.id}`} stones={stones} thing={thing} bare />}
      {/* A capture gets its tags once it is filed. */}
      {!note.inInbox && <TagSection key={`tags-${note.id}`} noteTags={note.tags} allTags={tags} />}
      {fromSource && <FromSource notes={fromSource} />}
      <Links key={note.id} noteId={note.id} linked={listed} thing={thing} arrived={arrived} />
      <UsedIn essays={essays} />
    </>
  );
  const count = listed.length + essays.length + (fromSource?.length ?? 0);
  const marked = <MarkPlace place={arrived ? "not-linked" : places[thing]} />;

  // A capture keeps the inbox's way of writing until it is filed.
  if (note.inInbox) {
    return (
      <NotePage count={count} details={details}>
        {marked}
        <h1 className="sr-only">{noteLabel(note)}</h1>
        <InboxCard id={note.id} />
      </NotePage>
    );
  }

  const source = note.sourceId ? (sources.find((one) => one.id === note.sourceId) ?? null) : null;
  // The words the page shows, as its editor will cut them, to draw them read before the editor loads and to know what they link to.
  const words = splitScaffold(note.body, {
    title: note.title,
    source: note.source ?? "",
    fromVault: note.sourcePath !== null,
    shape: note.scaffold,
  }).visible;
  const links = await resolveNoteLinks(supabase, linkKeysIn(words));

  // The words, alone in the middle of the page.
  return (
    <NoteShell key={note.id} noteId={note.id}>
      <NotePage
        noteId={note.id}
        count={count}
        details={details}
        steps={
          arrived && (
            <Suspense fallback={<div data-note-steps="" />}>
              <Steps noteId={note.id} />
            </Suspense>
          )
        }
      >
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
            scaffold: note.scaffold ?? undefined,
            createdAt: note.createdAt,
            sourcePath: note.sourcePath,
            sourceNote: source && { id: source.id, title: source.title, type: source.type },
            sourceType: note.sourceType,
            tags: note.tags,
          }}
          opened={opened}
          sources={sources.filter((one) => one.id !== note.id)}
          tags={tags}
          primitives={fromSource ? fromSource.length : null}
          links={links}
          preview={<ReadView text={words} links={links} />}
        />
        {arrived && <PageSuggestions noteId={note.id} thing={thing} linked={listed} />}
      </NotePage>
    </NoteShell>
  );
}
