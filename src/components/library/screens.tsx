import { DownloadIcon } from "lucide-react";
import Link from "next/link";
import { cookies } from "next/headers";
import { cache } from "react";

import { iconName } from "@/components/shell/icons";
import { NewPrimitive, NoPrimitives } from "@/components/library/new-primitive";
import { type NoteRow, NoteRows, type NoteSection } from "@/components/library/note-rows";
import { BarAction, type Choice, ClearSearch, ListControls, type ListChoice, type ListFilter, ListViews } from "@/components/shell/list-controls";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { Count } from "@/components/shell/count";
import type { TableSpec } from "@/components/shell/data-table";
import { cardsValue, columnsCookie, hiddenFrom, type TableColumn, viewCookie } from "@/lib/list-columns";
import { inDirection, listHref, type ListQuery, reversed } from "@/lib/list-query";
import { kindLabels, kindPlurals, primitiveKinds, sourceTypeLabels, sourceTypes, type Kind } from "@/lib/notes/kinds";
import { looseEndsParam, param } from "@/lib/notes/note-input";
import { readLeftUnlinked } from "@/lib/notes/not-linked";
import { countPrimitives, listNotes, listSources, listTags, type ListedNote, type MixedNote, type TabledNote } from "@/lib/notes/queries";
import { getCards, listPieces } from "@/lib/pieces/queries";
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
  label: "Show",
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
    { value: "tag", label: "Tag" },
    { value: "none", label: "None" },
  ],
};

const primitiveSort: ListChoice = {
  key: "sort",
  label: "Sort",
  choices: [
    { value: "title", label: "Title" },
    { value: "kind", label: "Kind" },
    { value: "source", label: "Source" },
    { value: "links", label: "Most links" },
    { value: "written", label: "Date written" },
    { value: "edited", label: "Last edited" },
  ],
};

/** The columns of the Primitives, without the one the list is grouped by: its headings say that. */
function primitiveColumns(query: ListQuery): TableColumn[] {
  const kind: TableColumn = { id: "kind", label: "Kind", sort: "kind" };
  const source: TableColumn = { id: "source", label: "Source", wide: true, sort: "source" };
  const tags: TableColumn = { id: "tags", label: "Tags", as: "tags" };
  // Loose ends have no links, and come the longest untouched first.
  if (query.show) return [kind, source, tags, { id: "edited", label: "Last edited", as: "date" }];
  return [
    ...(query.group ? [kind] : []),
    ...(query.group === "source" ? [] : [source]),
    tags,
    { id: "links", label: "Links", as: "count", sort: "links", falls: true },
    { id: "written", label: "Written", as: "date", sort: "written", falls: true },
  ];
}

/** The columns of a list the writer has hidden, so the page comes without them. */
export const hiddenColumns = async (list: string) => hiddenFrom((await cookies()).get(columnsCookie(list))?.value);

/** Whether the writer sees a list as cards, so the page comes with its words. */
export const seenAsCards = async (list: string) => (await cookies()).get(viewCookie(list))?.value === cardsValue;

const kindChoices: Choice[] = primitiveKinds.map((kind) => ({ value: kind, label: kindLabels[kind] }));

/** What an address asks for of a choice, if it is one of them and not the first, which an address leaves out. */
const chosen = ({ key, choices }: ListChoice, params: Awaited<SearchParams>) =>
  choices.slice(1).find((choice) => choice.value === param(params[key]))?.value;

/** Whether the address asks for the order the other way about. */
const orderOf = (params: Awaited<SearchParams>) => (param(params.order) === reversed ? reversed : undefined);

// A primitive with no source comes after those with one.
const bySource = (a: TabledNote, b: TabledNote) =>
  Number(!a.source?.trim()) - Number(!b.source?.trim()) || (a.source ?? "").localeCompare(b.source ?? "");
const kindOrder = (note: TabledNote) => primitiveKinds.findIndex((kind) => kind === note.kind);

function sortPrimitives(notes: TabledNote[], query: ListQuery): TabledNote[] {
  const by: Record<string, (a: TabledNote, b: TabledNote) => number> = {
    kind: (a, b) => kindOrder(a) - kindOrder(b),
    source: bySource,
    links: (a, b) => b.links - a.links,
    written: (a, b) => b.writtenAt.localeCompare(a.writtenAt),
    edited: lastChangedFirst,
  };
  const first = by[query.sort ?? ""];
  return inDirection([...notes].sort((a, b) => first?.(a, b) || byTitle(a, b)), query);
}

// The bar and the list read the same primitives once a request.
const readPrimitives = cache(async (key: string) => {
  const query = JSON.parse(key) as ListQuery;
  const supabase = await createClient();
  const tags = await listTags(supabase);
  const looseEnds = query.show === looseEndsParam;
  // A primitive the writer has left unlinked is not a loose end.
  const left = looseEnds ? readLeftUnlinked(supabase) : null;
  const still = async (notes: TabledNote[]) => {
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
    order: orderOf(params),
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
      columns={{ list: "primitives", columns: primitiveColumns(query) }}
      cards
      focusSearch={focusSearch}
      found={{ shown: notes.length, all }}
    >
      <NewPrimitive />
    </ListControls>
  );
}

/** A note as a row. `meta` is the one fact a plain list says after its title. */
export const noteItem = (note: ListedNote | MixedNote, meta?: string | null): NoteRow => {
  const mixed = "inInbox" in note ? note : undefined;
  const primitive = !mixed?.inInbox && primitiveKinds.some((kind) => kind === note.kind);
  return {
    id: note.id,
    href: mixed?.piece ? `/pieces/${note.id}` : `/notes/${note.id}`,
    title: note.title,
    untitled: mixed?.piece ? "No claim yet" : undefined,
    kind: mixed?.inInbox
      ? "Capture"
      : mixed?.sourceType
        ? sourceTypeLabels[mixed.sourceType].one
        : note.kind
          ? kindLabels[note.kind]
          : "Primitive",
    meta: meta ?? undefined,
    tags: note.tags,
    // A capture is filed or deleted from the inbox, where what it holds can be seen.
    // An essay written in Hone has no delete.
    removable: !mixed?.inInbox && !mixed?.piece,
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

  const cards = await seenAsCards("primitives");
  const read = cards ? await getCards(await createClient(), notes.map((note) => note.id)) : null;
  const item = (note: TabledNote): NoteRow => ({
    ...noteItem(note),
    words: read ? (read.get(note.id)?.words ?? "") : undefined,
    cells: { kind: note.kind && kindLabels[note.kind], source: note.source || read?.get(note.id)?.source, sourceType: read?.get(note.id)?.sourceType, links: note.links, written: note.writtenAt, edited: note.updatedAt },
  });
  const sorted = query.show ? notes : sortPrimitives(notes, query);
  let sections: NoteSection[];
  if (query.show || query.group === "none") sections = [{ id: "primitives", items: sorted.map(item) }];
  else if (query.group === "source") {
    const named = [...new Set(notes.flatMap((note) => note.source?.trim() || []))].sort((a, b) => a.localeCompare(b));
    sections = [
      ...named.map((source, at) => ({ id: `source-${at}`, label: source, icon: "source" as const, items: sorted.filter((note) => note.source?.trim() === source).map(item) })),
      { id: "no-source", label: "No source", icon: "source", items: sorted.filter((note) => !note.source?.trim()).map(item) },
    ];
  } else if (query.group === "tag") {
    // Under each tag it has, so a tag's primitives are all in one place.
    const named = tags.filter((tag) => notes.some((note) => note.tags.some((one) => one.id === tag.id)));
    sections = [
      ...named.map((tag) => ({ id: `tag-${tag.id}`, label: tag.name, icon: "tag" as const, items: sorted.filter((note) => note.tags.some((one) => one.id === tag.id)).map(item) })),
      { id: "no-tag", label: "No tag", icon: "tag", items: sorted.filter((note) => !note.tags.length).map(item) },
    ];
  } else {
    sections = primitiveKinds.map((kind) => ({ id: kind, label: kindPlurals[kind], icon: kind, items: sorted.filter((note) => note.kind === kind).map(item) }));
  }
  sections = sections.filter((section) => section.items.length > 0);
  const table: TableSpec = {
    list: "primitives",
    columns: primitiveColumns(query),
    hidden: await hiddenColumns("primitives"),
    cards: { sent: cards, bySource: !query.show && query.group === "source" },
    sorting: query.show ? undefined : { path: primitivesPath, query, first: "title" },
  };
  return <NoteRows label={query.show ? "Loose ends" : "Primitives"} sections={sections} now={now} tags={tags} essays={essays} table={table} />;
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
    { value: "type", label: "Type" },
    { value: "added", label: "Date added" },
    { value: "edited", label: "Last edited" },
  ],
};

const sourceColumns = (query: ListQuery): TableColumn[] => [
  // Its headings say the type where the list is grouped by it.
  ...(query.group ? [{ id: "type", label: "Type", sort: "type" }] : []),
  { id: "primitives", label: "Primitives", as: "count", sort: "primitives", falls: true },
  { id: "tags", label: "Tags", as: "tags" },
  { id: "added", label: "Added", as: "date", sort: "added", falls: true },
];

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
    order: orderOf(params),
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
      columns={{ list: "sources", columns: sourceColumns(query) }}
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
      <ListEmpty plant="sprig" action={<EmptyAction href="/import">Import a vault</EmptyAction>}>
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
    tags: source.tags,
    cells: { type: source.type ? sourceTypeLabels[source.type].one : null, primitives: source.noteCount, added: source.createdAt },
    removable: true,
  });
  type Source = (typeof shown)[number];
  const typeOrder = (source: Source) => types.findIndex((type) => type.value === (source.type ?? "other"));
  const by: Record<string, (a: Source, b: Source) => number> = {
    primitives: (a, b) => b.noteCount - a.noteCount,
    title: byTitle,
    type: (a, b) => typeOrder(a) - typeOrder(b),
    added: (a, b) => b.createdAt.localeCompare(a.createdAt),
    edited: lastChangedFirst,
  };
  const ordered = inDirection([...shown].sort((a, b) => by[query.sort ?? "primitives"](a, b) || byTitle(a, b)), query);

  // Under a heading for each type, as the vault keeps them in a folder for each.
  const sections: NoteSection[] = query.group
    ? [{ id: "sources", items: ordered.map(item) }]
    : types
        .map((type) => ({ id: type.value, label: type.label, icon: iconName(type.value, "source"), items: ordered.filter((source) => (source.type ?? "other") === type.value).map(item) }))
        .filter((section) => section.items.length > 0);
  const table: TableSpec = {
    list: "sources",
    columns: sourceColumns(query),
    hidden: await hiddenColumns("sources"),
    sorting: { path: sourcesPath, query, first: "primitives" },
  };
  return <NoteRows label="Sources" sections={sections} now={now} tags={await listTags(await createClient())} table={table} />;
}
