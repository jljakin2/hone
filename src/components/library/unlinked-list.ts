import type { NoteRow } from "@/components/library/note-rows";

/** Something done here. `fresh` until any list the server sends is sure to have been read after it was saved. */
export type Doing = { fresh: boolean };

/** A link made here. */
export type Made = Doing & { note: string; other: string };

/**
 * The list of primitives to link as the writer goes through it. Its order is
 * the one it had when it was opened, whatever the server sends after that, so
 * nothing moves under them.
 */
export type Unlinked = {
  /** The rows the server last sent. */
  sent: NoteRow[];
  /** Every row there has been, so one that is taken back has its row. */
  rows: Map<string, NoteRow>;
  order: string[];
  /** Taken back here, and maybe not in what the server last sent. */
  back: Map<string, Doing>;
  made: Made[];
  /** Left unlinked here. */
  left: Map<string, Doing>;
  deleted: Set<string>;
  /** The note the writer went to last. Undefined before they have gone to any. */
  at: string | null | undefined;
};

export const opened = (sent: NoteRow[]): Unlinked => ({
  sent,
  rows: new Map(sent.map((row) => [row.id, row])),
  order: sent.map((row) => row.id),
  back: new Map(),
  made: [],
  left: new Map(),
  deleted: new Set(),
  at: undefined,
});

const madeOn = (list: Unlinked, id: string) => list.made.some((link) => link.note === id || link.other === id);

const fresh = (of: Map<string, Doing>) => [...of].filter(([, doing]) => doing.fresh);

/** What was done, or with nothing named all of it, will be in whatever the server sends from now on. */
export function aged(list: Unlinked, doing?: Doing): Unlinked {
  const old = <T extends Doing>(one: T): T => (!doing || one === doing ? { ...one, fresh: false } : one);
  const every = (of: Map<string, Doing>) => new Map([...of].map(([id, one]) => [id, old(one)]));
  return { ...list, made: list.made.map(old), back: every(list.back), left: every(list.left) };
}

/** The server has sent the list again. It knows of everything done here but what is still fresh. */
export function arrived(list: Unlinked, sent: NoteRow[]): Unlinked {
  const ids = new Set(sent.map((row) => row.id));
  // Linked, and stayed on: it goes when the writer moves on, not before.
  const staying = list.at && !ids.has(list.at) && madeOn(list, list.at) ? list.at : null;
  return {
    sent,
    rows: new Map([...list.rows, ...sent.map((row) => [row.id, row] as const)]),
    order: [...list.order, ...[...ids].filter((id) => !list.rows.has(id))],
    back: new Map([...fresh(list.back), ...(staying ? [[staying, { fresh: false }] as const] : [])]),
    made: list.made.filter((link) => link.fresh || link.note === staying || link.other === staying),
    left: new Map(fresh(list.left)),
    deleted: new Set([...list.deleted].filter((id) => ids.has(id))),
    at: list.at,
  };
}

const isListed = (list: Unlinked, id: string) => list.back.has(id) || list.sent.some((row) => row.id === id);

/** The notes still to be linked, in order. */
export function toLink(list: Unlinked): string[] {
  const listed = new Set([...list.sent.map((row) => row.id), ...list.back.keys()]);
  const linked = new Set(list.made.flatMap((link) => [link.note, link.other]));
  return list.order.filter((id) => listed.has(id) && !linked.has(id) && !list.left.has(id) && !list.deleted.has(id));
}

/** The nearest note still to be linked after this one in `order`, or failing that before it. */
export function onwards(list: Unlinked, id: string, order = list.order): string | null {
  const open = new Set(toLink(list));
  const at = order.indexOf(id);
  return order.slice(at + 1).find((one) => open.has(one)) ?? order.slice(0, Math.max(at, 0)).findLast((one) => open.has(one)) ?? null;
}

/** The nearest note still to be linked this way from here, if there is one. */
export function stepFrom(list: Unlinked, id: string, way: 1 | -1): string | undefined {
  const open = new Set(toLink(list));
  const at = list.order.indexOf(id);
  return way === 1 ? list.order.slice(at + 1).find((one) => open.has(one)) : list.order.slice(0, at).findLast((one) => open.has(one));
}

/**
 * The note shown. `kept` is where the writer was when they left this page in
 * this tab, and the order the list had then: gone from the list since, the one
 * that came after it is shown.
 */
export function shownNote(list: Unlinked, kept: { at: string | null; order: string[] }): string | null {
  const want = list.at === undefined ? kept.at : list.at;
  const order = list.at === undefined ? kept.order : list.order;
  if (want && isListed(list, want) && !list.left.has(want) && !list.deleted.has(want)) return want;
  return (want && onwards(list, want, order)) || (toLink(list)[0] ?? null);
}

/** The rows on the list: those still to be linked, and the one shown until the writer moves on from it. */
export function listedRows(list: Unlinked, shown: string | null): string[] {
  const open = new Set(toLink(list));
  // A deleted one keeps its place for its undo; the rows themselves hide it.
  return list.order.filter((id) => open.has(id) || id === shown || list.deleted.has(id));
}
