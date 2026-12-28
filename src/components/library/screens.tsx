import { DownloadIcon } from "lucide-react";
import Link from "next/link";
import { cache } from "react";

import { NewPrimitive, NoPrimitives } from "@/components/library/new-primitive";
import { type NoteRow, NoteRows, type NoteSection } from "@/components/library/note-rows";
import { BarAction, type Choice, ClearSearch, ListControls, type ListChoice, type ListFilter, ListViews } from "@/components/shell/list-controls";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { Count } from "@/components/shell/count";
import { listHref, type ListQuery } from "@/lib/list-query";
import { kindLabels, kindPlurals, primitiveKinds, sourceTypeLabels, sourceTypes, type Kind } from "@/lib/notes/kinds";
import { looseEndsParam, param } from "@/lib/notes/note-input";
import { readLeftUnlinked } from "@/lib/notes/not-linked";
import { countPrimitives, listNotes, listSources, listTags, type ListedNote, type MixedNote } from "@/lib/notes/queries";
import { listPieces } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";
import { visitTime } from "@/lib/visit";

// The data-reading parts of the library's lists: Primitives and Sources. Each
// page puts them in Suspense under a bar that is there at once.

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

const primitiveGroup: ListChoice = {
  key: "group",
  label: "Group",
  choices: [
    { value: "kind", label: "Kind" },
    { value: "source", label: "Source" },
    { value: "none", label: "None" },
  ],
};

const primitiveSort: ListChoice = {
  key: "sort",
  label: "Sort",
  choices: [
    { value: "title", label: "Title" },
    { value: "edited", label: "Last edited" },
    { value: "added", label: "Date added" },
  ],
};

const kindChoices: Choice[] = primitiveKinds.map((kind) => ({ value: kind, label: kindLabels[kind] }));

/** What an address asks for of a choice, if it is one of them and not the first, which an address leaves out. */
const chosen = ({ key, choices }: ListChoice, params: Awaited<SearchParams>) =>
  choices.slice(1).find((choice) => choice.value === param(params[key]))?.value;

/** The date a row shows: the one its list is in the order of, and none where it is in the order of something else. */
const dateFor = (sort: string | undefined, dates: { createdAt: string; updatedAt: string }) =>
  sort === "edited" ? dates.updatedAt : sort === "added" ? dates.createdAt : undefined;

/** Puts a list, already by title, in the order asked for. */
function inOrder<Item extends { title: string; createdAt: string; updatedAt: string }>(items: Item[], sort: string | undefined): Item[] {
  if (sort === "edited") return [...items].sort(lastChangedFirst);
  if (sort === "added") return [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || byTitle(a, b));
  return [...items].sort(byTitle);
}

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
    group: chosen(primitiveGroup, params),
    sort: chosen(primitiveSort, params),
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
      group={query.show ? undefined : primitiveGroup}
      sort={query.show ? undefined : primitiveSort}
      views={primitiveViews}
      focusSearch={focusSearch}
      found={{ shown: notes.length, all }}
    >
      <NewPrimitive />
    </ListControls>
  );
}

/** A note as a row. Its date is passed only where the list is in the order of one. */
export const noteItem = (note: ListedNote | MixedNote, meta?: string | null, at?: string): NoteRow => {
  const mixed = "inInbox" in note ? note : undefined;
  const primitive = !mixed?.inInbox && primitiveKinds.some((kind) => kind === note.kind);
  return {
    id: note.id,
    href: `/notes/${note.id}`,
    title: note.title,
    kind: mixed?.inInbox
      ? "Capture"
      : mixed?.sourceType
        ? sourceTypeLabels[mixed.sourceType].one
        : note.kind
          ? kindLabels[note.kind]
          : "Primitive",
    meta: meta ?? undefined,
    tags: note.tags,
    at,
    // A capture is filed or deleted from the inbox, where what it holds can be seen.
    removable: !mixed?.inInbox,
    primitive: primitive ? note.kind : undefined,
  };
};

export async function PrimitivesList({ searchParams }: { searchParams: SearchParams }) {
  const { query, notes, tags, essays } = await primitives(searchParams);
  const now = await visitTime();

  if (!notes.length) {
    if (query.q || query.kind || query.tag) {
      const filters = [query.kind && kindLabels[query.kind as Kind], tags.find((tag) => tag.id === query.tag)?.name].flatMap((name) => (name ? [name] : []));
      return (
        <NothingMatches path={primitivesPath} query={query} keep={["show", "group", "sort"]} what={query.show ? "loose ends" : "primitives"} filters={filters} />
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

  const item = (note: ListedNote) =>
    // The heading says the source where they are grouped by it.
    noteItem(note, query.group === "source" ? undefined : note.source, query.show ? note.updatedAt : dateFor(query.sort, note));
  const sorted = query.show ? notes : inOrder(notes, query.sort);
  let sections: NoteSection[];
  if (query.show || query.group === "none") sections = [{ id: "primitives", items: sorted.map(item) }];
  else if (query.group === "source") {
    const named = [...new Set(notes.flatMap((note) => note.source?.trim() || []))].sort((a, b) => a.localeCompare(b));
    sections = [
      ...named.map((source, at) => ({ id: `source-${at}`, label: source, items: sorted.filter((note) => note.source?.trim() === source).map(item) })),
      { id: "no-source", label: "No source", items: sorted.filter((note) => !note.source?.trim()).map(item) },
    ];
  } else {
    sections = primitiveKinds.map((kind) => ({ id: kind, label: kindPlurals[kind], items: sorted.filter((note) => note.kind === kind).map(item) }));
  }
  sections = sections.filter((section) => section.items.length > 0);
  return <NoteRows label={query.show ? "Loose ends" : "Primitives"} sections={sections} now={now} tags={tags} essays={essays} />;
}

// Sources

const sourcesPath = "/sources";

const sourceGroup: ListChoice = {
  key: "group",
  label: "Group",
  choices: [
    { value: "type", label: "Type" },
    { value: "none", label: "None" },
  ],
};

const sourceSort: ListChoice = {
  key: "sort",
  label: "Sort",
  choices: [
    { value: "primitives", label: "Most primitives" },
    { value: "title", label: "Title" },
    { value: "added", label: "Date added" },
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
  // The tags on any source, each once, with how many carry it.
  const tags = [...new Map(all.flatMap((source) => source.tags).map((tag) => [tag.id, tag.name]))]
    .map(([value, label]) => ({ value, label, count: all.filter((source) => source.tags.some((tag) => tag.id === value)).length }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const query: ListQuery = {
    type: types.find((type) => type.value === param(params.type))?.value,
    tag: tags.find((tag) => tag.value === param(params.tag))?.value,
    q: param(params.q)?.trim() || undefined,
    group: chosen(sourceGroup, params),
    sort: chosen(sourceSort, params),
  };
  const words = query.q?.toLowerCase().split(/\s+/) ?? [];
  const shown = all.filter(
    (source) =>
      (!query.type || (source.type ?? "other") === query.type) &&
      (!query.tag || source.tags.some((tag) => tag.id === query.tag)) &&
      words.every((word) => source.title.toLowerCase().includes(word)),
  );
  return { query, all, shown, types, tags };
}

export async function SourcesCount({ searchParams }: { searchParams: SearchParams }) {
  const { all } = await sources(searchParams);
  return <Count all={all.length} />;
}

export async function SourcesControls({ searchParams }: { searchParams: SearchParams }) {
  const { query, types, tags, all, shown } = await sources(searchParams);
  return (
    <ListControls
      path={sourcesPath}
      query={query}
      search="Search sources"
      filters={[
        { key: "type", label: "Type", choices: types },
        { key: "tag", label: "Tag", searchable: true, choices: tags },
      ].filter((filter) => filter.choices.length > 0)}
      group={sourceGroup}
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
  const { query, all, shown, types, tags } = await sources(searchParams);
  const now = await visitTime();

  if (!all.length) {
    return (
      <ListEmpty action={<EmptyAction href="/import">Import a vault</EmptyAction>}>
        The books, articles and talks your primitives come from are listed here.
      </ListEmpty>
    );
  }
  if (!shown.length) {
    const filters = [types.find((one) => one.value === query.type), tags.find((one) => one.value === query.tag)].flatMap((one) => (one ? [one.label] : []));
    return <NothingMatches path={sourcesPath} query={query} keep={["group", "sort"]} what="sources" filters={filters} />;
  }

  const item = (source: (typeof shown)[number]): NoteRow => ({
    id: source.id,
    href: `/notes/${source.id}`,
    title: source.title,
    kind: source.type ? sourceTypeLabels[source.type].one : "Source",
    end: source.noteCount > 0 ? `${source.noteCount} ${source.noteCount === 1 ? "primitive" : "primitives"}` : undefined,
    tags: source.tags,
    at: dateFor(query.sort, source),
    removable: true,
  });
  const ordered = query.sort ? inOrder(shown, query.sort) : [...shown].sort((a, b) => b.noteCount - a.noteCount || byTitle(a, b));

  // Under a heading for each type, as the vault keeps them in a folder for each.
  const sections: NoteSection[] = query.group
    ? [{ id: "sources", items: ordered.map(item) }]
    : types
        .map((type) => ({ id: type.value, label: type.label, items: ordered.filter((source) => (source.type ?? "other") === type.value).map(item) }))
        .filter((section) => section.items.length > 0);
  return <NoteRows label="Sources" sections={sections} now={now} tags={await listTags(await createClient())} />;
}
