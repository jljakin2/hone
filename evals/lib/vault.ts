import { readFileSync } from "node:fs";

import { type CandidateRow, vaultMax } from "@/lib/notes/suggested-links";
import { linkKey, wikilink } from "@/lib/notes/wikilinks";

/** A note as the database keeps it: the columns the finder reads, and the ones that say what it may pick. */
export type VaultNote = {
  id: string;
  title: string;
  body: string;
  source: string | null;
  source_path: string | null;
  scaffold: string | null;
  kind: string | null;
  in_inbox: boolean;
  source_id: string | null;
  created_at: string;
  updated_at: string;
  arrived_at: string;
};

/** One workspace's notes and what the writer has settled between them. */
export type Vault = {
  notes: VaultNote[];
  /** The writer's own links. */
  links: { note_a: string; note_b: string }[];
  /** Suggestions the writer turned down: on `note_id`, never `dismissed_id` again. */
  dismissals: { note_id: string; dismissed_id: string }[];
  /** Notes the writer said are to stay without links. */
  leftUnlinked: string[];
};

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

export function readVault(path: string): Vault {
  const read = readJson(path);
  if (!read || typeof read !== "object" || !("notes" in read) || !isList(read.notes) || !("links" in read) || !isList(read.links)) {
    throw new Error(`${path} is not a vault: it needs "notes" and "links".`);
  }
  // Written by `export` or by hand as the sample is; its rows are trusted to be whole.
  const vault = read as Partial<Vault> & Pick<Vault, "notes" | "links">;
  return { notes: vault.notes, links: vault.links, dismissals: vault.dismissals ?? [], leftUnlinked: vault.leftUnlinked ?? [] };
}

const changed = (note: VaultNote) => Math.max(Date.parse(note.updated_at), Date.parse(note.arrived_at));
// As Postgres counts them: characters, not the halves of an emoji.
const left = (text: string, most: number) => (text.length <= most ? text : [...text].slice(0, most).join(""));
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The two notes of a link, in the order the database keeps them. */
export type Link = [string, string];

export const sameLink = (link: { note_a: string; note_b: string }, [a, b]: Link) =>
  (link.note_a === a && link.note_b === b) || (link.note_a === b && link.note_b === a);

/** The notes a note is linked to, with one link left out when it is being hidden. */
export function linkedTo(vault: Vault, noteId: string, hidden?: Link): string[] {
  return vault.links
    .filter((link) => (link.note_a === noteId || link.note_b === noteId) && !(hidden && sameLink(link, hidden)))
    .map((link) => (link.note_a === noteId ? link.note_b : link.note_a));
}

/**
 * A note's text without its links to another note, as it read before the
 * writer linked them: a vault's link is written in the text, by the other
 * note's name, and would give a hidden partner away.
 */
function withoutLinksTo(body: string, other: VaultNote): string {
  const names = new Set([other.title.trim().toLowerCase(), other.source_path ? linkKey(other.source_path) : ""]);
  const named = (target: string) => names.has(linkKey(target));
  return body
    .replace(wikilink, (link, target: string) => (named(target) ? "" : link))
    .replace(/\[[^\]\n]*\]\(\s*<?([^)>\s]+)[^)\n]*\)/g, (link, href: string) => (named(URL.canParse(href) ? "" : decoded(href)) ? "" : link));
}

function decoded(href: string): string {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

/**
 * What the database's `link_candidates` gives for a note when every note is
 * asked about, worked out here from the export (the SQL is in
 * supabase/migrations/20261226224426_model_link_picks.sql): the note and
 * every note but sources, the latest changed kept past the app's limit, each
 * cut as the database cuts it and marked when it is never to be picked, then
 * oldest first as the app asks for them. `hidden` is a link to leave out, so
 * the note at its other end may be picked: the link is taken out of both
 * notes' text as well.
 */
export function linkCandidates(vault: Vault, noteId: string, hidden?: Link): CandidateRow[] {
  const own = vault.notes.find((note) => note.id === noteId);
  if (!own) return [];
  const passedOver = new Set([
    noteId,
    ...linkedTo(vault, noteId, hidden),
    ...vault.dismissals.filter((one) => one.note_id === noteId).map((one) => one.dismissed_id),
    ...(own.source_id ? [own.source_id] : []),
    ...vault.notes.filter((note) => note.source_id === noteId).map((note) => note.id),
  ]);
  const found = vault.notes.filter((note) => note.id === noteId || note.kind !== "source");
  const partner = hidden?.includes(noteId) ? vault.notes.find((note) => note.id === (hidden[0] === noteId ? hidden[1] : hidden[0])) : undefined;
  const text = (note: VaultNote) => (!partner ? note.body : note.id === noteId ? withoutLinksTo(note.body, partner) : note.id === partner.id ? withoutLinksTo(note.body, own) : note.body);
  const seenAt = new Date(found.reduce((latest, note) => Math.max(latest, changed(note)), 0)).toISOString();
  return found
    .sort((a, b) => Number(b.id === noteId) - Number(a.id === noteId) || changed(b) - changed(a) || byId(a, b))
    .slice(0, vaultMax + 1)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || byId(a, b))
    .map((note) => ({
      id: note.id,
      title: note.title,
      body: left(text(note), note.id === noteId ? 12000 : 1500),
      source: note.source,
      source_path: note.source_path,
      scaffold: note.scaffold,
      kind: note.kind,
      created_at: note.created_at,
      passed_over: passedOver.has(note.id),
      seen_at: seenAt,
    }));
}
