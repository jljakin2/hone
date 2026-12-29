import type { NoteSection } from "@/components/library/note-rows";
import { noteItem } from "@/components/library/screens";
import { Count } from "@/components/shell/count";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import type { TableSpec } from "@/components/shell/data-table";
import type { RowSection } from "@/components/shell/row";
import type { TableColumn } from "@/lib/list-columns";
import { notLinked } from "@/lib/notes/note-input";
import { stepHref } from "@/lib/pieces/step";
import { visitTime } from "@/lib/visit";

import { type EssayRow, EssayRows, HealthNoteRows, OnceTagRows } from "./group-rows";
import { type HealthList, healthLists, listHref, type OwnPage } from "./lists";
import { NumbersStrip } from "./numbers-strip";
import { topRows } from "./pages";
import { readLists, readNumbers, readRepeats } from "./read";

/** The four numbers. None for a writer with no primitives, whom the lists give a first step. */
export async function HealthNumbers() {
  const numbers = await readNumbers();
  return numbers.now.primitives ? <NumbersStrip numbers={numbers} /> : null;
}

const source: TableColumn = { id: "source", label: "Source", wide: true };
const tagsColumn: TableColumn = { id: "tags", label: "Tags", as: "tags" };

/** The notes on a page of their own are a table, as in the library. Their order is the view, so none is sorted. */
const tables: Partial<Record<HealthList, TableSpec>> = {
  "one-link": { list: "one-link", columns: [{ id: "other", label: "Linked to", wide: true }, source, tagsColumn] },
  "closed-sources": { list: "closed-sources", columns: [{ id: "primitives", label: "Primitives", as: "count" }, tagsColumn] },
  repeats: { list: "repeats", columns: [{ id: "other", label: "Repeats", wide: true }, { id: "how", label: "What is alike", wide: true }, source] },
};

/** The rows of one of the lists that are notes. */
async function noteItems(list: HealthList): Promise<NoteSection["items"]> {
  if (list === "repeats") {
    return (await readRepeats()).map(({ note, how, of }) => ({
      // Two of one title are told apart by where they came from, and any others by their titles.
      ...noteItem(note, of === note.title ? note.source : `as “${of}”`),
      note: how,
      cells: { other: of, how, source: note.source },
    }));
  }
  const { noLinks, oneLink, closedSources } = await readLists();
  if (list === "no-links") return noLinks.map((note) => noteItem(note, note.source));
  if (list === "one-link") return oneLink.map(({ note, to }) => ({
      ...noteItem(note, to && `Linked to “${to}”`),
      cells: { other: to, source: note.source },
    }));
  return closedSources.map(({ source, primitives }) => ({
    ...noteItem(source),
    end: `${primitives.toLocaleString("en-GB")} ${primitives === 1 ? "primitive" : "primitives"}`,
    cells: { primitives },
  }));
}

async function essayItems(): Promise<EssayRow[]> {
  const { emptyPieces, emptyEssays } = await readLists();
  return [
    ...emptyPieces.map(
      (piece): EssayRow => ({
        id: piece.id,
        href: stepHref(piece.id, piece.step),
        title: piece.claim,
        untitled: "No claim yet",
        kind: "Atomic essay",
        meta: piece.doneAt === null ? piece.step : "Done",
        cells: { step: piece.doneAt === null ? piece.step : "Done" },
        done: piece.doneAt !== null,
      }),
    ),
    ...emptyEssays.map((note): EssayRow => ({ id: note.id, href: `/notes/${note.id}`, title: note.title, kind: "Atomic essay", cells: { step: "Done" }, removable: true })),
  ];
}

/** How many one of the lists holds, and its rows: under the heading given, or on a page of their own. */
async function readList(list: HealthList, heading?: Pick<RowSection, "label" | "top" | "icon">) {
  const { label, ...own } = healthLists.find(({ id }) => id === list)!;
  const none = heading ? undefined : own.none;
  const { tags, tagsOnce, tagOn, pieces } = await readLists();
  if (list === "tags-used-once") {
    return { count: tagsOnce.length, rows: <OnceTagRows label={label} heading={heading} tags={tags} on={tagOn} /> };
  }
  if (list === "essays") {
    const items = await essayItems();
    return { count: items.length, rows: <EssayRows label={label} heading={heading} items={items} none={none} /> };
  }
  const table = heading ? undefined : tables[list];
  // A table says it in a column.
  const items = (await noteItems(list)).map((item) => (table ? { ...item, note: undefined } : item));
  return {
    count: items.length,
    rows: (
      <HealthNoteRows
        label={label}
        none={none}
        table={table}
        sections={[{ id: list, ...heading, items }]}
        now={await visitTime()}
        tags={tags.map(({ id, name }) => ({ id, name }))}
        essays={pieces.filter((piece) => piece.doneAt === null).map(({ id, claim }) => ({ id, claim }))}
      />
    ),
  };
}

/** Each list that has something in it, by its first rows, then a line for each that has nothing. */
export async function HealthLists() {
  if (!(await readNumbers()).now.primitives) {
    return (
      <ListEmpty action={<EmptyAction href="/inbox?new">New capture</EmptyAction>}>
        Once you have primitives, this page shows where their links need work.
      </ListEmpty>
    );
  }
  const lists = await Promise.all(
    healthLists.map(async ({ id, label, icon, none }) => ({
      id,
      none,
      ...(await readList(id, { label, icon, top: { rows: topRows, href: id === "no-links" ? notLinked.href : listHref(id), always: id === "no-links" } })),
    })),
  );
  const clear = lists.filter((list) => !list.count);
  return (
    <>
      {/* An empty one keeps its place unseen: leaving would take what the bar says with it. */}
      {lists.map(({ id, count, rows }) => (
        <div key={id} hidden={!count}>
          {rows}
        </div>
      ))}
      {clear.length > 0 && (
        <ul className="flex flex-col gap-step-1 text-ui text-pretty text-muted-foreground">
          {clear.map(({ none }) => (
            <li key={none}>{none}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export async function HealthListCount({ list }: { list: OwnPage }) {
  return <Count all={(await readList(list)).count} />;
}

export async function HealthListRows({ list }: { list: OwnPage }) {
  const { count, rows } = await readList(list);
  return count ? rows : <ListEmpty>{healthLists.find(({ id }) => id === list)!.none}</ListEmpty>;
}
