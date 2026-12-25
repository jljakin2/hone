import { LibraryIcon, NotebookTextIcon, SearchXIcon, TagIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { NoteRows } from "@/components/library/note-rows";
import { type Choice, ListControls, type ListChoice, type ListFilter, ListViews } from "@/components/shell/list-controls";
import { ControlsSkeleton } from "@/components/shell/controls-skeleton";
import { ListEmpty } from "@/components/shell/list-empty";
import { markOf } from "@/components/shell/mark";
import { Count, Page } from "@/components/shell/page";
import type { RowItem, RowSection } from "@/components/shell/row";
import { RowsSkeleton } from "@/components/shell/row";
import { buttonVariants } from "@/components/ui/button";
import { listHref, type ListQuery } from "@/lib/list-query";
import { kindLabels, kindPlurals, kinds, primitiveKinds, sourceTypeLabels, sourceTypes, type Kind } from "@/lib/notes/kinds";
import { isUuid, looseEndsParam, param } from "@/lib/notes/note-input";
import { countPrimitives, getTagged, listNotes, listSources, listTags, type ListedNote, type MixedNote } from "@/lib/notes/queries";
import { createClient } from "@/lib/supabase/server";
import { visitTime } from "@/lib/visit";

// The data-reading parts of the library's lists: Primitives, Sources and a
// tag. Each page puts them in Suspense under a bar that is there at once.

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title);
const lastChangedFirst = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt);

/** A search or a filter found nothing: say what was asked, and offer the way back. */
function NothingMatches({ path, query, keep, what }: { path: string; query: ListQuery; keep: string[]; what: string }) {
  const kept = Object.fromEntries(keep.map((key) => [key, query[key]]));
  return (
    <ListEmpty
      icon={<SearchXIcon />}
      title={query.q ? `Nothing matches “${query.q}”` : `No ${what} match these filters`}
      action={
        <Link href={listHref(path, kept)} className={buttonVariants({ variant: "outline" })}>
          Clear {query.q ? "search" : "filters"}
        </Link>
      }
    />
  );
}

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
  const [notes, all] = await Promise.all([
    listNotes(supabase, {
      section: "notecards",
      // Any other kind, such as an atomic essay, has a section of its own.
      kind: primitiveKinds.find((kind) => kind === query.kind),
      // A tag that is not one of the writer's, or no longer exists, is no filter.
      tagId: tags.some((tag) => tag.id === query.tag) ? query.tag : undefined,
      typing: query.q,
      looseEnds,
    }),
    looseEnds ? listNotes(supabase, { section: "notecards", looseEnds }).then((notes) => notes.length) : countPrimitives(supabase),
  ]);
  return { tags, notes, all };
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
  const { notes, all } = await primitives(searchParams);
  return <Count shown={notes.length} all={all} />;
}

export async function PrimitivesViews({ searchParams }: { searchParams: SearchParams }) {
  const { query } = await primitives(searchParams);
  return <ListViews path={primitivesPath} query={query} views={primitiveViews} />;
}

export async function PrimitivesControls({ searchParams }: { searchParams: SearchParams }) {
  const { query, tags, focusSearch } = await primitives(searchParams);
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
    />
  );
}

const noteItem = (note: ListedNote | MixedNote, meta?: string | null): RowItem => {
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
    removable: primitive,
  };
};

const kindOrder = (kind: Kind | null) => (kind ? kinds.indexOf(kind as (typeof kinds)[number]) : kinds.length);

export async function PrimitivesList({ searchParams }: { searchParams: SearchParams }) {
  const { query, notes } = await primitives(searchParams);
  const now = await visitTime();

  if (!notes.length) {
    if (query.q || query.kind || query.tag) {
      return <NothingMatches path={primitivesPath} query={query} keep={["show", "sort"]} what={query.show ? "loose ends" : "primitives"} />;
    }
    return query.show ? (
      <ListEmpty icon={<NotebookTextIcon />} title="No loose ends">
        Every primitive is tied to another or used in an atomic essay.
      </ListEmpty>
    ) : (
      <ListEmpty
        icon={<NotebookTextIcon />}
        title="No primitives yet"
        action={
          <Link href="/inbox" className={buttonVariants({ variant: "outline" })}>
            Open the inbox
          </Link>
        }
      >
        A capture filed from the inbox becomes a primitive.
      </ListEmpty>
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
  const sections: RowSection[] = [{ id: "primitives", items: sorted.map((note) => noteItem(note, note.source)) }];
  return <NoteRows label={query.show ? "Loose ends" : "Primitives"} sections={sections} now={now} columns={{ meta: true, tags: true }} />;
}

// Sources

const sourcesPath = "/sources";

const sourceSort: ListChoice = {
  key: "sort",
  label: "Sort by",
  choices: [
    { value: "primitives", label: "Most primitives" },
    { value: "title", label: "Title" },
    { value: "type", label: "Type" },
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
  const { all, shown } = await sources(searchParams);
  return <Count shown={shown.length} all={all.length} />;
}

export async function SourcesControls({ searchParams }: { searchParams: SearchParams }) {
  const { query, types } = await sources(searchParams);
  return (
    <ListControls
      path={sourcesPath}
      query={query}
      search="Search sources"
      filters={[{ key: "type", label: "Type", choices: types.map(({ value, label }) => ({ value, label })) }]}
      sort={sourceSort}
    />
  );
}

export async function SourcesList({ searchParams }: { searchParams: SearchParams }) {
  const { query, all, shown, types } = await sources(searchParams);
  const now = await visitTime();

  if (!all.length) {
    return (
      <ListEmpty
        icon={<LibraryIcon />}
        title="No sources yet"
        action={
          <Link href="/import" className={buttonVariants({ variant: "outline" })}>
            Import a vault
          </Link>
        }
      >
        The files in your vault’s Source folder come in here.
      </ListEmpty>
    );
  }
  if (!shown.length) return <NothingMatches path={sourcesPath} query={query} keep={["sort"]} what="sources" />;

  const item = (source: (typeof shown)[number]): RowItem => ({
    id: source.id,
    href: `/notes/${source.id}`,
    title: source.title,
    mark: "source",
    kind: source.type ? sourceTypeLabels[source.type].one : "Source",
    // Under a heading that names the type, the row does not say it again.
    meta: [
      query.sort !== "type" && (source.type ? sourceTypeLabels[source.type].one : "Source"),
      source.noteCount > 0 && `${source.noteCount} ${source.noteCount === 1 ? "primitive" : "primitives"}`,
    ]
      .filter(Boolean)
      .join(" · "),
    at: source.updatedAt,
  });

  const sections: RowSection[] =
    query.sort === "type"
      ? types
          .map((type) => ({ id: type.value, label: type.label, items: shown.filter((source) => (source.type ?? "other") === type.value).map(item) }))
          .filter((section) => section.items.length > 0)
      : [
          {
            id: "sources",
            items: (query.sort === "title"
              ? shown
              : query.sort === "edited"
                ? [...shown].sort(lastChangedFirst)
                : [...shown].sort((a, b) => b.noteCount - a.noteCount || byTitle(a, b))
            ).map(item),
          },
        ];
  return <NoteRows label="Sources" sections={sections} now={now} columns={{ meta: true }} />;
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
      title={<span className="inline-block h-3.5 w-32 rounded-md bg-muted align-middle" />}
      list={<ControlsSkeleton filters={["Kind"]} sort />}
    >
      <RowsSkeleton />
    </Page>
  );
}

/** A tag's page: everything under it, in the one list, with the kinds of thing there as its filter. */
export async function TagScreen({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const id = (await params).id.toLowerCase();
  if (!isUuid(id)) notFound();
  const tagged = await getTagged(await createClient(), id);
  if (!tagged) notFound();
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
  const what = (note: MixedNote) =>
    note.inInbox ? "In the inbox" : note.sourceType ? sourceTypeLabels[note.sourceType].one : note.kind && kindLabels[note.kind];

  return (
    <Page
      type="list"
      title={tag.name}
      count={<Count shown={shown.length} all={notes.length} />}
      list={
        <ListControls
          path={path}
          query={query}
          search="Search this tag"
          filters={[{ key: "kind", label: "Kind", choices: shelves }]}
          sort={tagSort}
        />
      }
    >
      {!notes.length ? (
        <ListEmpty icon={<TagIcon />} title="Nothing has this tag yet">
          Add it to a primitive from the primitive’s own page.
        </ListEmpty>
      ) : !shown.length ? (
        <NothingMatches path={path} query={query} keep={["sort"]} what="things" />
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
          columns={{ meta: true, tags: true }}
        />
      )}
    </Page>
  );
}
