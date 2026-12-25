import { notFound } from "next/navigation";

import { ChipLinks } from "@/components/notes/chip-links";
import { NoteList } from "@/components/notes/note-list";
import { ListWide } from "@/components/tags/room";
import { TagHeader } from "@/components/tags/tag-header";
import { kindPlurals, kinds, type Kind } from "@/lib/notes/kinds";
import { isUuid, param } from "@/lib/notes/note-input";
import { getTagged } from "@/lib/notes/queries";
import { createClient } from "@/lib/supabase/server";
import { listCountedTags } from "@/lib/tags/queries";

/**
 * A tag's own page: everything under it, with a chip for each kind of thing
 * there, under a header that renames, merges or deletes the tag.
 */
export async function TagScreen({ params, searchParams }: Pick<PageProps<"/tags/[id]">, "params" | "searchParams">) {
  const id = (await params).id.toLowerCase();
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [tagged, tags] = await Promise.all([getTagged(supabase, id), listCountedTags(supabase)]);
  const tag = tags.find((one) => one.id === id);
  if (!tagged || !tag) notFound();

  const { notes } = tagged;
  const shelf = (note: (typeof notes)[number]) => (note.inInbox ? "inbox" : note.kind);
  const labels: [Kind | "inbox", string][] = [
    ...[...kinds, "source" as const].map((kind): [Kind, string] => [kind, kindPlurals[kind]]),
    ["inbox", "In the inbox"],
  ];
  const chips = labels
    .map(([value, label]) => ({ value, label, count: notes.filter((note) => shelf(note) === value).length }))
    .filter((chip) => chip.count > 0);
  const asked = param((await searchParams).kind);
  const current = chips.find((chip) => chip.value === asked)?.value;

  return (
    <ListWide names={tags.map((one) => one.name)}>
      <TagHeader key={tag.id} tag={tag} tags={tags} />
      <div className="flex flex-col gap-3">
        <ChipLinks label="Kinds" name="kind" path={`/tags/${tag.id}`} total={notes.length} chips={chips} current={current} />
        <NoteList
          label={`Tagged ${tag.name}`}
          notes={current ? notes.filter((note) => shelf(note) === current) : notes}
          empty="Nothing has this tag yet."
        />
      </div>
    </ListWide>
  );
}
