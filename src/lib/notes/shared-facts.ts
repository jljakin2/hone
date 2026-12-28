import { noteTextColumns, noteWords } from "@/lib/pieces/queries";
import { wordsOf } from "@/lib/search/find";
import type { Client } from "@/lib/supabase/signed-in";

import type { SuggestedLink } from "./suggested-links";

const factsShown = 2;
const namesShown = 3;
/** The facts are extra: past this the suggestions go without them. */
const readWithin = 1000;
/** How much of each note is looked through for words. */
const wordsRead = 20_000;

type Linked = { other: { id: string; title: string } | null }[];
type FactRow = {
  id: string;
  title: string;
  body: string;
  source: string | null;
  source_path: string | null;
  scaffold: string | null;
  source_id: string | null;
  tags: { tags: { id: string; name: string } | null }[];
  links_a: Linked;
  links_b: Linked;
};

const factColumns = `id, ${noteTextColumns}, source_id, tags:note_tags(tags(id, name)), links_a:note_links!note_links_note_a_workspace_id_fkey(other:notes!note_links_note_b_workspace_id_fkey(id, title)), links_b:note_links!note_links_note_b_workspace_id_fkey(other:notes!note_links_note_a_workspace_id_fkey(id, title))`;

// Words of five letters or more that say nothing about what a note is on. Shorter ones are never quoted.
const common = new Set(
  `about above across actually after again against almost alone along already although always among another anyone anything around
  asked asking aware based basically became because become becomes becoming before began begin beginning behind being believe below besides
  better between beyond bring called cannot cause certain certainly change changed changes clear clearly comes coming common complete
  completely consider could couldn course create created definitely despite didn different difficult doesn doing during early easier easily
  either enough entire especially essentially every everyone everything exactly example examples except extremely feeling feels finally
  finding first follow following forward found further general generally getting given gives giving going great greater happen happened
  happening happens hasn having haven heard helps herself himself however idea ideas important inside instead isn itself keeps kinds knowing
  known large largely later least leave leaves likely little living longer looked looking looks makes making matter matters maybe means
  meant might moment months moving mostly myself nearly necessary needed needs never nothing notes number often others otherwise ourselves
  outside overall particular particularly people perhaps person place point points possible probably problem problems putting question
  quite rather really reason reasons result right said saying second seems sense several should shouldn simple simply since single small
  somebody somehow someone something sometimes somewhere start started starting starts still stuff taken takes taking talking tells thank
  their theirs them themselves there therefore these thing things think thinking third those though thought thoughts three through
  throughout times today together toward towards tried truly trying turns under understand unless until using usually various wanted wanting
  wants wasn weren whatever where whether which while whole whose within without words working works world would wouldn write years yourself
  yourselves`.split(/\s+/),
);

// Image embeds and web addresses, which are not the writer's words.
const embeds = /!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g;
const addresses = /https?:\/\/\S+/g;
// `wordsOf` breaks a word at an accent kept as its own character, so a word that still has one is never quoted.
const broken = /[\p{L}\p{M}]*\p{M}[\p{L}\p{M}]*/gu;

/** How often each word that could be quoted is used. */
function wordCounts(note: FactRow): Map<string, number> {
  const words = noteWords({ ...note, body: note.body.replace(embeds, " ") }).slice(0, wordsRead);
  const text = `${note.title}\n${words}`.replace(addresses, " ").normalize("NFC").replace(broken, " ");
  const counts = new Map<string, number>();
  for (const word of wordsOf(text)) {
    if (/^\p{L}{5,}$/u.test(word) && !common.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return counts;
}

const tagsOf = (note: FactRow) => note.tags.flatMap(({ tags }) => tags ?? []);
const linksOf = (note: FactRow) => [...note.links_a, ...note.links_b].flatMap(({ other }) => other ?? []);

/**
 * The name of the source both came from. Each note has it as written, perhaps
 * with a page or an author after it, so where the two differ only a name that
 * holds for both is given.
 */
function sharedSource(a: FactRow, b: FactRow): string | undefined {
  const [short, long] = [a.source?.trim() ?? "", b.source?.trim() ?? ""].sort((one, two) => one.length - two.length);
  if (a.source_id && b.source_id && a.source_id !== b.source_id) return undefined;
  if (short && short.toLowerCase() === long.toLowerCase()) return short;
  if (!a.source_id || a.source_id !== b.source_id) return undefined;
  const title = [...linksOf(a), ...linksOf(b)].find((note) => note.id === a.source_id)?.title.trim();
  if (title) return title;
  const after = long.slice(short.length);
  return short && long.toLowerCase().startsWith(short.toLowerCase()) && /^[^\p{L}\p{N}]/u.test(after) ? short : undefined;
}

/** What two notes share, the most telling first: what the writer tied together by hand, then where both came from, then words. */
function sharedFacts(open: FactRow, openWords: Map<string, number>, other: FactRow): string[] {
  const source = sharedSource(open, other);
  const otherLinks = new Set(linksOf(other).map((note) => note.id));
  // A source both came from is said as that, not as a link.
  const links = linksOf(open)
    .filter((note) => otherLinks.has(note.id) && !(source && note.id === open.source_id && note.id === other.source_id))
    .map((note) => note.title.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  const otherTags = new Set(tagsOf(other).map((tag) => tag.id));
  const tags = tagsOf(open)
    .filter((tag) => otherTags.has(tag.id))
    .map((tag) => tag.name)
    .sort((a, b) => a.localeCompare(b));

  const facts: string[] = [];
  if (links.length) facts.push(`Both link to ${links[0]}`);
  if (tags.length) facts.push(`Both tagged ${tags.slice(0, namesShown).join(", ")}`);
  if (source) facts.push(`Both from ${source}`);
  if (facts.length < factsShown) {
    const said = new Set(wordsOf([...links, ...tags, source ?? ""].join(" ")));
    const words = [...wordCounts(other)]
      .flatMap(([word, count]) => {
        const here = openWords.get(word);
        return here && !said.has(word) ? [{ word, uses: Math.min(here, count) }] : [];
      })
      // Come back to in both, a word is what they are on. Among equals a longer one is less ordinary.
      .sort((a, b) => b.uses - a.uses || b.word.length - a.word.length || a.word.localeCompare(b.word))
      .slice(0, namesShown);
    if (words.length) facts.push(`Both say ${words.map(({ word }) => `“${word}”`).join(", ")}`);
  }
  return facts.slice(0, factsShown);
}

/**
 * The same suggestions in the same order, each with what it shares with the
 * open note (decision 0063). Plain code reads it from the writer's own notes;
 * no model is asked.
 */
export async function withSharedFacts(supabase: Client, noteId: string, notes: SuggestedLink[]): Promise<SuggestedLink[]> {
  if (!notes.length) return notes;
  const { data } = await supabase
    .from("notes")
    .select(factColumns)
    .in("id", [noteId, ...notes.map((note) => note.id)])
    .abortSignal(AbortSignal.timeout(readWithin))
    .overrideTypes<FactRow[], { merge: false }>();
  const rows = new Map(data?.map((row) => [row.id, row]));
  const open = rows.get(noteId);
  if (!open) return notes;
  const openWords = wordCounts(open);
  return notes.map((note) => {
    const row = rows.get(note.id);
    return row ? { ...note, shares: sharedFacts(open, openWords, row) } : note;
  });
}
