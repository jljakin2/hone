import { DownloadIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { NewPrimitive, NoPrimitives } from "@/components/library/new-primitive";
import { type NoteRow, NoteRows, type NoteSection } from "@/components/library/note-rows";
import { BarAction, type Choice, ClearSearch, ListControls, type ListChoice, type ListFilter, ListViews } from "@/components/shell/list-controls";
import { ControlsSkeleton } from "@/components/shell/controls-skeleton";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { markOf } from "@/components/shell/mark";
import { Count } from "@/components/shell/count";
import { Crumb } from "@/components/shell/crumb";
import { Page } from "@/components/shell/page";
import { RowsSkeleton } from "@/components/shell/row";
import { TagActions, TagActionsMenu, TagRename } from "@/components/tags/tag-header";
import { listHref, type ListQuery } from "@/lib/list-query";
import { kindLabels, kindPlurals, kinds, primitiveKinds, sourceTypeLabels, sourceTypes, type Kind } from "@/lib/notes/kinds";
import { isUuid, looseEndsParam, param } from "@/lib/notes/note-input";
import { readLeftUnlinked } from "@/lib/notes/not-linked";
import { countPrimitives, getTagged, listNotes, listSources, listTags, type ListedNote, type MixedNote } from "@/lib/notes/queries";
import { listPieces } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";
import { listCountedTags } from "@/lib/tags/queries";
import { visitTime } from "@/lib/visit";

// The data-reading parts of the library's lists: Primitives, Sources and a
// tag. Each page puts them in Suspense under a bar that is there at once.

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title);
const lastChangedFirst = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt);

/** A search or a filter found nothing: say what was asked, filters by name, and offer the way back. */
function NothingMatches({ path, query, keep, what, filters = [] }: { path: string; query: ListQuery; keep: string[]; what: string; filters?: string[] }) {
  const kept = Object.fromEntries(keep.map((key) => [key, query[key]]));
  const named = new Intl.ListFormat("en-GB", { type: "conjunction" }).format(filters);
  if (query.q) {
    return (
      <ListEmpty action={<ClearSearch />}>
        Nothing matches “{query.q}”{named && ` in ${named}`}.
      </ListEmpty>
    );
  }
  return (
    <ListEmpty action={<EmptyAction href={listHref(path, kept)}>Clear filters</EmptyAction>}>
      No {what} match {named || "these filters"}.
    </ListEmpty>
  );
}

/** The atomic essays a primitive can be added to from its row. */
export const inProgress = async (supabase: Awaited<ReturnType<typeof createClient>>) =>
  (await listPieces(supabase, { inProgress: true })).map(({ id, claim }) => ({ id, claim }));

// Primitives

const primitivesPath = "/notecards";

const primitiveViews: ListChoice = {
  key: "show",
  label: "View",
  choices: [
    { value: "", label: "All" },
    { value: looseEndsParam, label: "Loose ends" },
  ],
};

const primitiveSort: ListChoice = {
  key: "sort",
  label: "Sort by",
  choices: [
    { value: "edited", label: "Last edited" },
    { value: "title", label: "Title" },
    { value: "kind", label: "Kind" },
    { value: "source", label: "Source" },
  ],
};

const kindChoices: Choice[] = primitiveKinds.map((kind) => ({ value: kind, label: kindLabels[kind], mark: kind }));

// The bar and the list read the same primitives once a request.
const readPrimitives = cache(async (key: string) => {
  const query = JSON.parse(key) as ListQuery;
  const supabase = await createClient();
  const tags = await listTags(supabase);
  const looseEnds = query.show === looseEndsParam;
  // A primitive the writer has left unlinked is not a loose end.
  const left = looseEnds ? readLeftUnlinked(supabase) : null;
  const still = async (notes: ListedNote[]) => {
    const ids = await left;
    return ids ? notes.filter((note) => !ids.has(note.id)) : notes;
  };
  const [notes, all, essays] = await Promise.all([
    listNotes(supabase, {
      section: "notecards",
      // Any other kind, such as an atomic essay, has a section of its own.
      kind: primitiveKinds.find((kind) => kind === query.kind),
      // A tag that is not one of the writer's, or no longer exists, is no filter.
      tagId: tags.some((tag) => tag.id === query.tag) ? query.tag : undefined,
      typing: query.q,
      looseEnds,
    }).then(still),
    looseEnds ? listNotes(supabase, { section: "notecards", looseEnds })
          .then(still)
          .then((notes) => notes.length) : countPrimitives(supabase),
    inProgress(supabase),
  ]);
  return { tags, notes, all, essays };
});

async function primitives(searchParams: SearchParams) {
  const params = await searchParams;
  const query: ListQuery = {
    show: param(params.show) === looseEndsParam ? looseEndsParam : undefined,
    kind: primitiveKinds.find((kind) => kind === param(params.kind)),
    tag: param(params.tag) || undefined,
    q: param(params.q)?.trim() || undefined,
    sort: primitiveSort.choices.slice(1).find((choice) => choice.value === param(params.sort))?.value,
  };
  const read = await readPrimitives(JSON.stringify(query));
  // A tag that is gone is dropped from the address the controls build on.
  if (!read.tags.some((tag) => tag.id === query.tag)) query.tag = undefined;
  return { query, focusSearch: "search" in params, ...read };
}

export async function PrimitivesCount({ searchParams }: { searchParams: SearchParams }) {
  const { all } = await primitives(searchParams);
  return <Count all={all} />;
}

export async function PrimitivesViews({ searchParams }: { searchParams: SearchParams }) {
  const { query } = await primitives(searchParams);
  return <ListViews path={primitivesPath} query={query} views={primitiveViews} />;
}

export async function PrimitivesControls({ searchParams }: { searchParams: SearchParams }) {
  const { query, tags, focusSearch, notes, all } = await primitives(searchParams);
  const filters: ListFilter[] = [
    { key: "kind", label: "Kind", choices: kindChoices },
    { key: "tag", label: "Tag", searchable: true, choices: tags.map((tag) => ({ value: tag.id, label: tag.name })) },
  ];
  return (
    <ListControls
      path={primitivesPath}
      query={query}
      search="Search primitives"
      filters={filters}
      // Loose ends come the longest untouched first: that order is the view.
      sort={query.show ? undefined : primitiveSort}
      views={primitiveViews}
      focusSearch={focusSearch}
      found={{ shown: notes.length, all }}
    >
      <NewPrimitive />
    </ListControls>
  );
}

export const noteItem = (note: ListedNote | MixedNote, meta?: string | null): NoteRow => {
  const mixed = "inInbox" in note ? note : undefined;
  const primitive = !mixed?.inInbox && primitiveKinds.some((kind) => kind === note.kind);
  return {
    id: note.id,
    href: `/notes/${note.id}`,
    title: note.title,
    mark: markOf({ kind: note.kind, inInbox: mixed?.inInbox, sourceType: mixed?.sourceType }),
    kind: mixed?.inInbox
      ? "Capture"
      : mixed?.sourceType
        ? sourceTypeLabels[mixed.sourceType].one
        : note.kind
          ? kindLabels[note.kind]
          : "Primitive",
    meta: meta ?? undefined,
    tags: note.tags,
    at: note.updatedAt,
    // A capture is filed or deleted from the inbox, where what it holds can be seen.
    removable: !mixed?.inInbox,
    primitive: primitive ? note.kind : undefined,
  };
};

const kindOrder = (kind: Kind | null) => (kind ? kinds.indexOf(kind as (typeof kinds)[number]) : kinds.length);

export async function PrimitivesList({ searchParams }: { searchParams: SearchParams }) {
  const { query, notes, tags, essays } = await primitives(searchParams);
  const now = await visitTime();

  if (!notes.length) {
    if (query.q || query.kind || query.tag) {
      const filters = [query.kind && kindLabels[query.kind as Kind], tags.find((tag) => tag.id === query.tag)?.name].flatMap((name) => (name ? [name] : []));
      return (
        <NothingMatches path={primitivesPath} query={query} keep={["show", "sort"]} what={query.show ? "loose ends" : "primitives"} filters={filters} />
      );
    }
    return query.show ? (
      <ListEmpty action={<EmptyAction href={primitivesPath}>Show all primitives</EmptyAction>}>
        No loose ends. Every primitive is tied to another or used in an atomic essay.
      </ListEmpty>
    ) : (
      <NoPrimitives />
    );
  }

  const sorted = query.show
    ? notes
    : query.sort === "title"
      ? [...notes].sort(byTitle)
      : query.sort === "kind"
        ? [...notes].sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind) || byTitle(a, b))
        : query.sort === "source"
          ? // Those with a source first, by its name.
            [...notes].sort((a, b) => Number(!a.source) - Number(!b.source) || (a.source ?? "").localeCompare(b.source ?? "") || byTitle(a, b))
          : [...notes].sort(lastChangedFirst);
  const sections: NoteSection[] = [{ id: "primitives", items: sorted.map((note) => noteItem(note, note.source)) }];
  return <NoteRows label={query.show ? "Loose ends" : "Primitives"} sections={sections} now={now} tags={tags} essays={essays} />;
}

// Sources

const sourcesPath = "/sources";

const sourceSort: ListChoice = {
  key: "sort",
  label: "Sort by",
  choices: [
    { value: "primitives", label: "Most primitives" },
    { value: "title", label: "Title" },
    { value: "edited", label: "Last edited" },
  ],
};

const readSources = cache(async () => listSources(await createClient()));

async function sources(searchParams: SearchParams) {
  const params = await searchParams;
  const all = await readSources();
  const types = [...sourceTypes.map((type) => ({ value: type as string, label: sourceTypeLabels[type].many })), { value: "other", label: "Other sources" }]
    .map((type) => ({ ...type, count: all.filter((source) => (source.type ?? "other") === type.value).length }))
    .filter((type) => type.count > 0);
  const query: ListQuery = {
    type: types.find((type) => type.value === param(params.type))?.value,
    q: param(params.q)?.trim() || undefined,
    sort: sourceSort.choices.slice(1).find((choice) => choice.value === param(params.sort))?.value,
  };
  const words = query.q?.toLowerCase().split(/\s+/) ?? [];
  const shown = all.filter(
    (source) =>
      (!query.type || (source.type ?? "other") === query.type) && words.every((word) => source.title.toLowerCase().includes(word)),
  );
  return { query, all, shown, types };
}

export async function SourcesCount({ searchParams }: { searchParams: SearchParams }) {
  const { all } = await sources(searchParams);
  return <Count all={all.length} />;
}

export async function SourcesControls({ searchParams }: { searchParams: SearchParams }) {
  const { query, types, all, shown } = await sources(searchParams);
  return (
    <ListControls
      path={sourcesPath}
      query={query}
      search="Search sources"
      filters={[{ key: "type", label: "Type", choices: types.map(({ value, label }) => ({ value, label })) }]}
      sort={sourceSort}
      found={{ shown: shown.length, all: all.length }}
    >
      <ImportSources />
    </ListControls>
  );
}

/**
 * The Sources page's one action. A source comes from a vault's Source folder
 * and nowhere else, so the way to a new one is the import.
 */
export function ImportSources() {
  return <BarAction label="Import" icon={<DownloadIcon aria-hidden="true" />} nativeButton={false} render={<Link href="/import" />} />;
}

export async function SourcesList({ searchParams }: { searchParams: SearchParams }) {
  const { query, all, shown, types } = await sources(searchParams);
  const now = await visitTime();

  if (!all.length) {
    return (
      <ListEmpty action={<EmptyAction href="/import">Import a vault</EmptyAction>}>
        The books, articles and talks your primitives come from are listed here.
      </ListEmpty>
    );
  }
  if (!shown.length) {
    const type = types.find((one) => one.value === query.type)?.label;
    return <NothingMatches path={sourcesPath} query={query} keep={["sort"]} what="sources" filters={type ? [type] : []} />;
  }

  const item = (source: (typeof shown)[number]): NoteRow => ({
    id: source.id,
    href: `/notes/${source.id}`,
    title: source.title,
    mark: "source",
    kind: source.type ? sourceTypeLabels[source.type].one : "Source",
    // Its type is the heading it sits under.
    meta: source.noteCount > 0 ? `${source.noteCount} ${source.noteCount === 1 ? "primitive" : "primitives"}` : undefined,
    at: source.updatedAt,
    removable: true,
  });
  const ordered =
    query.sort === "title"
      ? shown
      : query.sort === "edited"
        ? [...shown].sort(lastChangedFirst)
        : [...shown].sort((a, b) => b.noteCount - a.noteCount || byTitle(a, b));

  // Under a small heading for each type, as the vault keeps them in a folder for each.
  const sections: NoteSection[] = types
    .map((type) => ({ id: type.value, label: type.label, items: ordered.filter((source) => (source.type ?? "other") === type.value).map(item) }))
    .filter((section) => section.items.length > 0);
  return <NoteRows label="Sources" sections={sections} now={now} />;
}

// A tag

const tagSort: ListChoice = {
  key: "sort",
  label: "Sort by",
  choices: [
    { value: "title", label: "Title" },
    { value: "edited", label: "Last edited" },
    { value: "kind", label: "Kind" },
  ],
};

/** The bar of a tag's page while the tag is read. */
export function TagSkeleton() {
  return (
    <Page
      type="list"
      title={<Crumb href="/tags">Tags</Crumb>}
      list={<ControlsSkeleton filters={["Kind"]} sort />}
    >
      <RowsSkeleton />
    </Page>
  );
}

/**
 * A tag's page: everything under it, in the one list, with the kinds of thing
 * there as its filter, under "Tags / name" and the menu that renames, merges
 * or deletes the tag.
 */
export async function TagScreen({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const id = (await params).id.toLowerCase();
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [tagged, tags, essays] = await Promise.all([getTagged(supabase, id), listCountedTags(supabase), inProgress(supabase)]);
  const counted = tags.find((one) => one.id === id);
  if (!tagged || !counted) notFound();
  const asked = await searchParams;
  const now = await visitTime();

  const { tag, notes } = tagged;
  const path = `/tags/${tag.id}`;
  const shelf = (note: MixedNote) => (note.inInbox ? "inbox" : (note.kind ?? "inbox"));
  const shelves: Choice[] = [
    ...[...kinds, "source" as const].map((kind) => ({ value: kind as string, label: kindPlurals[kind], mark: markOf({ kind }) })),
    { value: "inbox", label: "In the inbox", mark: "capture" as const },
  ].filter((choice) => notes.some((note) => shelf(note) === choice.value));
  const query: ListQuery = {
    kind: shelves.find((choice) => choice.value === param(asked.kind))?.value,
    q: param(asked.q)?.trim() || undefined,
    sort: tagSort.choices.slice(1).find((choice) => choice.value === param(asked.sort))?.value,
  };
  const words = query.q?.toLowerCase().split(/\s+/) ?? [];
  const shown = notes.filter(
    (note) => (!query.kind || shelf(note) === query.kind) && words.every((word) => note.title.toLowerCase().includes(word)),
  );
  const sorted =
    query.sort === "edited"
      ? [...shown].sort(lastChangedFirst)
      : query.sort === "kind"
        ? [...shown].sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind) || byTitle(a, b))
        : shown;
  // A primitive's kind is the colour of its mark; what is not a primitive says what it is.
  const what = (note: MixedNote) =>
    note.inInbox
      ? "In the inbox"
      : note.sourceType
        ? sourceTypeLabels[note.sourceType].one
        : note.kind === "source" || note.kind === "atomic_essay"
          ? kindLabels[note.kind]
          : undefined;

  return (
    <TagActions key={tag.id} tag={counted} tags={tags}>
      <Page
        type="list"
        title={
          <Crumb href="/tags" title={tag.name}>
            Tags
          </Crumb>
        }
        count={<Count all={notes.length} />}
        list={
          <ListControls
            path={path}
            query={query}
            search="Search this tag"
            filters={[{ key: "kind", label: "Kind", choices: shelves }]}
            sort={tagSort}
            found={{ shown: shown.length, all: notes.length }}
          >
            <TagActionsMenu />
          </ListControls>
        }
      >
        <TagRename />
        {!notes.length ? (
          <ListEmpty action={<EmptyAction href={primitivesPath}>Open Primitives</EmptyAction>}>
            Nothing has this tag yet. Add it from a primitive’s own page.
          </ListEmpty>
        ) : !shown.length ? (
          <NothingMatches
            path={path}
            query={query}
            keep={["sort"]}
            what="things"
            filters={shelves.flatMap((choice) => (choice.value === query.kind ? [choice.label] : []))}
          />
        ) : (
          <NoteRows
            label={`Tagged ${tag.name}`}
            // Every row here has this tag; its chips are the others.
            sections={[
              {
                id: "tagged",
                items: sorted.map((note) => ({ ...noteItem(note, what(note)), tags: note.tags.filter((other) => other.id !== tag.id) })),
              },
            ]}
            now={now}
            tags={tags}
            essays={essays}
          />
        )}
      </Page>
    </TagActions>
  );
}
