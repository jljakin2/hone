import { thingOf, isKind } from "@/lib/notes/kinds";

import { type Link, linkCandidates, linkedTo, type Vault } from "./vault";

/** One note to ask about. */
export type Case = {
  note: string;
  /** A link of the writer's own, left out for this ask so the note at its other end may be picked. */
  hide?: Link;
  /** The notes that belong: the hidden partner, none for a note that should get nothing, null when nobody has said. */
  expect: string[] | null;
};

/** Cases over one vault. `vault` is its file, beside this one. */
export type CaseSet = { name: string; vault: string; seed: number; cases: Case[] };

/** The same numbers for the same seed, on any machine (mulberry32). */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const mixed = [...items];
  for (let at = mixed.length - 1; at > 0; at -= 1) {
    const other = Math.floor(random() * (at + 1));
    [mixed[at], mixed[other]] = [mixed[other], mixed[at]];
  }
  return mixed;
}

/**
 * The cases a vault gives. Hold-out: each of the writer's links is hidden
 * once and one of its notes asked about, the other being the expected pick;
 * with them go the notes the writer left unlinked, which should get nothing.
 * A share of both is set aside as the final test, the same share for the
 * same seed. Unlinked: primitives with no link and no word from the writer
 * yet, for the writer to judge what the finder suggests.
 */
export function buildSets(vault: Vault, { seed, unlinked, testShare }: { seed: number; unlinked: number; testShare: number }) {
  const random = seeded(seed);
  const notes = new Map(vault.notes.map((note) => [note.id, note]));
  const ordered = <T>(items: T[], key: (item: T) => string) => [...items].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));

  const hidden: Case[] = [];
  for (const { note_a, note_b } of ordered(vault.links, (link) => `${link.note_a} ${link.note_b}`)) {
    const hide: Link = [note_a, note_b];
    // A direction is of use when the finder could answer it: the note asked about holds an idea, and its partner is on the list to pick.
    const bothWays: Link[] = [hide, [note_b, note_a]];
    const ways = bothWays.filter(([open, partner]) => {
      if (notes.get(open)?.kind === "source") return false;
      const row = linkCandidates(vault, open, hide).find((one) => one.id === partner);
      return row && !row.passed_over;
    });
    if (!ways.length) continue;
    const [open, partner] = ways[Math.floor(random() * ways.length)];
    hidden.push({ note: open, hide, expect: [partner] });
  }

  const linked = (id: string) => linkedTo(vault, id).length > 0;
  const left = new Set(vault.leftUnlinked);
  const nothing: Case[] = ordered([...left], (id) => id)
    .filter((id) => notes.has(id) && notes.get(id)?.kind !== "source" && !linked(id))
    .map((id) => ({ note: id, expect: [] }));

  const split = (cases: Case[]) => {
    const mixed = shuffled(cases, random);
    const held = Math.round(mixed.length * testShare);
    return { test: mixed.slice(0, held), dev: mixed.slice(held) };
  };
  const partners = split(hidden);
  const alone = split(nothing);

  const toJudge = shuffled(
    ordered(vault.notes, (note) => note.id).filter(
      (note) => thingOf(isKind(note.kind) ? note.kind : null, note.in_inbox) === "primitive" && !linked(note.id) && !left.has(note.id),
    ),
    random,
  )
    .slice(0, unlinked)
    .map((note): Case => ({ note: note.id, expect: null }));

  return { dev: [...partners.dev, ...alone.dev], test: [...partners.test, ...alone.test], unlinked: toJudge };
}
