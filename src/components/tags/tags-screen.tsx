import { notFound } from "next/navigation";

import { iconName } from "@/components/shell/icons";
import type { NoteSection } from "@/components/library/note-rows";
import { hiddenColumns, inProgress, noteItem, seenAsCards } from "@/components/library/screens";
import { TagPane } from "@/components/tags/tag-pane";
import { TagsManager } from "@/components/tags/tags-manager";
import { kindPlurals, kinds, sourceTypeLabels } from "@/lib/notes/kinds";
import { isUuid } from "@/lib/notes/note-input";
import { getTagged, listTags, type MixedNote } from "@/lib/notes/queries";
import { getCards } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";
import { listCountedTags } from "@/lib/tags/queries";
import { visitTime } from "@/lib/visit";

/** The Tags page's list: every tag with how many items carry it, with what is picked in it beside it. */
export async function TagsScreen({ children }: { children: React.ReactNode }) {
  return <TagsManager tags={await listCountedTags(await createClient())}>{children}</TagsManager>;
}

/** What one tag is on, by kind and by title. */
export async function TagScreen({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id.toLowerCase();
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [tagged, tags, essays, now, hidden, cards] = await Promise.all([
    getTagged(supabase, id),
    listTags(supabase),
    inProgress(supabase),
    visitTime(),
    hiddenColumns("tagged"),
    seenAsCards("tagged"),
  ]);
  if (!tagged) notFound();

  const { tag, notes } = tagged;
  const read = cards ? await getCards(supabase, notes.flatMap((note) => (note.piece ? [] : [note.id]))) : null;
  const shelf = (note: MixedNote) => (note.inInbox ? "inbox" : (note.kind ?? "inbox"));
  const item = (note: MixedNote) => ({
    // Every row here has this tag; those it shows are the others.
    ...noteItem(note, note.sourceType ? sourceTypeLabels[note.sourceType].one : note.source),
    tags: note.tags.filter((one) => one.id !== tag.id),
    cells: { source: note.source || read?.get(note.id)?.source, sourceType: read?.get(note.id)?.sourceType, kind: noteItem(note).kind, edited: note.updatedAt },
    // An essay written in Hone is its claim, which is its title.
    words: note.piece ? null : read ? (read.get(note.id)?.words ?? "") : undefined,
  });
  const sections: NoteSection[] = [
    ...[...kinds, "source" as const].map((kind) => ({ id: kind as string, label: kindPlurals[kind], icon: iconName(kind) })),
    { id: "inbox", label: "In the inbox", icon: "inbox" as const },
  ]
    .map((section) => ({
      ...section,
      items: notes
        .filter((note) => shelf(note) === section.id)
        .sort((a, b) => a.title.localeCompare(b.title))
        .map(item),
    }))
    .filter((section) => section.items.length > 0);
  return <TagPane key={tag.id} tag={{ id: tag.id, name: tag.name }} sections={sections} now={now} tags={tags} essays={essays} hidden={hidden} cards={cards} />;
}
