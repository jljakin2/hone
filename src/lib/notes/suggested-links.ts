import { createHash } from "node:crypto";

import { noteOpening, noteWords } from "@/lib/pieces/queries";
import { everyPage } from "@/lib/supabase/every-page";
import type { Database } from "@/lib/supabase/database.types";
import type { Client } from "@/lib/supabase/signed-in";

import { isKind, thingOf, type Thing } from "./kinds";
import { noteLabel, opening } from "./label";
import { linkModel, pickNotes, type ShownNote } from "./link-model";

/** One of the writer's own notes, offered as a link: its title, how it starts, and its words to read before deciding. */
export type SuggestedLink = {
  id: string;
  title: string;
  thing: Thing;
  opening: string;
  words: string;
  /** Whether `words` stops before the note does. */
  cut: boolean;
  /** Up to two facts it shares with the open note, from `withSharedFacts`. */
  shares?: string[];
};

/**
 * What to offer, and whether it is what the model picked, which is kept, and
 * not what the database found in its place. `spent` when that is because the
 * day's asks are used up, `failed` when a model that could be reached gave no
 * answer. With neither, an empty list means there are none.
 */
export type SuggestedLinks = { notes: SuggestedLink[]; picked: boolean; spent?: boolean; failed?: boolean };

/** What is wanted: only the picks already kept, as when a note is opened, or an answer, as when the writer asks. */
export type Ask = "kept" | "now";

const foundAtOnce = 12;
/** The most notes sent in one ask: past it, the latest changed. */
export const vaultMax = 2000;
/** With more notes than this changed since the last ask, all of them are sent again. */
const changesMax = 100;
/** How much of its own words each note is sent with, and the open one. */
export const startMax = 300;
const openMax = 6000;
/** The writer has suggestions within 20 seconds, so the model has a little less. */
export const answerWithin = 18_000;
/** With less than this left there is no use in asking. */
const answerLeast = 3000;
/** How long giving an ask back may hold up what is found in the model's place. */
const giveBackWithin = 2000;

type FoundNote = {
  id: string;
  title: string;
  body: string;
  cut: boolean;
  kind: string | null;
  in_inbox: boolean;
  source: string | null;
  source_path: string | null;
  scaffold: string | null;
};

function offered(note: FoundNote): SuggestedLink {
  const words = noteWords(note).trim();
  return {
    id: note.id,
    title: noteLabel({ title: note.title, body: words }),
    thing: thingOf(isKind(note.kind) ? note.kind : null, note.in_inbox),
    opening: noteOpening(note),
    words,
    cut: note.cut,
  };
}

type Candidate = ShownNote & { id: string; passedOver: boolean };
type Candidates = { open: ShownNote; hash: string; seenAt: string; notes: Candidate[]; others: number };

/** A row as `link_candidates` gives it. */
export type CandidateRow = Database["public"]["Functions"]["link_candidates"]["Returns"][number];

/**
 * The open note and the notes the model may pick from, oldest first so the
 * list reads the same from one ask to the next: every note, or those changed
 * since a time. Null when the open note is gone.
 */
async function gatherCandidates(supabase: Client, noteId: string, limit: number, since?: string): Promise<Candidates | null> {
  const rows = await everyPage((from, to) =>
    supabase
      .rpc("link_candidates", { p_note: noteId, p_since: since, p_limit: limit + 1 })
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  return candidatesFrom(rows, noteId);
}

/**
 * What the model is shown of the rows `link_candidates` found, in their
 * order. `start` is how much of each note goes with it: the app passes none,
 * and the evals in `evals/` change it.
 */
export function candidatesFrom(rows: CandidateRow[], noteId: string, start = startMax): Candidates | null {
  const own = rows.find((note) => note.id === noteId);
  if (!own) return null;

  const shown = (note: CandidateRow): ShownNote => {
    const words = noteWords(note).trim();
    return { title: noteLabel({ title: note.title, body: words }), words };
  };
  const { title, words } = shown(own);
  const open = { title, words: words.slice(0, openMax) };
  return {
    open,
    // With the model's name, so another model is asked afresh.
    hash: createHash("sha256").update(JSON.stringify([linkModel, open.title, open.words])).digest("hex"),
    seenAt: own.seen_at,
    // The open note is on the list with the rest, so the list is the same whichever is open.
    notes: rows
      .filter((note) => note.kind !== "source")
      .map((note) => {
        const { title, words } = shown(note);
        return { id: note.id, passedOver: note.passed_over, title, words: opening(words, start) };
      }),
    others: rows.length - 1,
  };
}

/** The places on the list never to be picked: the open note itself, and what is settled on it. */
export const neverPicked = (from: Candidates) => new Set(from.notes.flatMap((note, at) => (note.passedOver ? [at] : [])));

/**
 * Asks the model, and keeps what it picked. "failed" when nothing was asked,
 * answered or kept. Only an ask refused before any model ran is given back:
 * any other may have been paid for.
 */
async function askAndKeep(supabase: Client, noteId: string, from: Candidates, among: "all" | "changed", within: number): Promise<"kept" | "spent" | "failed"> {
  const never = neverPicked(from);
  let picks: number[] = [];
  if (never.size < from.notes.length) {
    if (within < answerLeast) return "failed";
    const { data: ticket, error } = await supabase.rpc("take_link_ask", { p_note: noteId });
    if (!ticket) return error ? "failed" : "spent";
    const answer = await pickNotes({ open: from.open, notes: from.notes.map(({ title, words }) => ({ title, words })), never }, within);
    if (answer === "refused") {
      await supabase.rpc("give_back_link_ask", { p_ticket: ticket }).abortSignal(AbortSignal.timeout(giveBackWithin));
    }
    if (!answer || answer === "refused") return "failed";
    picks = answer;
  }
  const { error } = await supabase.rpc("save_link_picks", {
    p_note: noteId,
    p_hash: from.hash,
    p_seen_at: from.seenAt,
    p_picks: picks.map((at) => from.notes[at].id),
    ...(among === "changed" && { p_among: from.notes.map((note) => note.id) }),
  });
  return error ? "failed" : "kept";
}

/**
 * The notes this one might link to, the likeliest first: what a model picked
 * from the writer's own notes (decision 0056). With `ask` "kept" that is only
 * what is already kept, and nothing is sent or searched. With "now" the model
 * is asked, unless neither this note's text nor another note has changed since
 * it last was. With no answer to be had, the database's `suggest_links` finds
 * them from shared tags, links two steps away and uncommon words. Null when
 * even those could not be read.
 */
export async function findSuggestedLinks(
  supabase: Client,
  noteId: string,
  { ask, reachable }: { ask: Ask; reachable: boolean },
): Promise<SuggestedLinks | null> {
  const started = Date.now();
  const keptPicks = () => supabase.rpc("kept_link_picks", { p_note: noteId });
  if (ask === "kept") {
    const { data, error } = await keptPicks();
    return { notes: (data ?? []).map(offered), picked: !error };
  }

  const [picked, asked] = await Promise.all([
    keptPicks(),
    supabase.from("link_asks").select("words_hash, seen_at").eq("note_id", noteId).maybeSingle(),
  ]);
  let kept = picked.data ?? [];
  let spent = false;
  // A model that could be reached has not answered. With none to reach, the database's own search is the whole ask.
  let failed = reachable;

  // An error here is a database without these tables yet, or one that did not answer.
  if (!picked.error && !asked.error) {
    try {
      const last = asked.data;
      const changed = last && (await gatherCandidates(supabase, noteId, changesMax + 1, last.seen_at));
      const sameText = changed?.hash === last?.words_hash;
      if (changed && sameText && changed.others === 0) return { notes: kept.map(offered), picked: true };
      if (reachable) {
        const some = changed && sameText && changed.others <= changesMax ? changed : null;
        const from = some ?? (await gatherCandidates(supabase, noteId, vaultMax));
        const outcome = from && (await askAndKeep(supabase, noteId, from, some ? "changed" : "all", answerWithin - (Date.now() - started)));
        spent = outcome === "spent";
        failed = outcome === "failed" || !outcome;
        if (outcome === "kept") {
          const now = await keptPicks();
          if (now.data) return { notes: now.data.map(offered), picked: true };
        }
      }
    } catch {
      // The notes could not be read for the model. The database may still find some itself.
    }
  } else {
    kept = [];
  }

  const { data, error } = await supabase.rpc("suggest_links", { p_note: noteId, p_limit: foundAtOnce });
  if (error) return kept.length ? { notes: kept.map(offered), picked: false, spent, failed } : null;
  const more = data.filter((note) => !kept.some((one) => one.id === note.id));
  return { notes: [...kept, ...more].map(offered), picked: false, spent, failed };
}
