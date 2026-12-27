import { cache } from "react";

import { NoPrimitives } from "@/components/library/new-primitive";
import { NoteRows } from "@/components/library/note-rows";
import { inProgress, noteItem } from "@/components/library/screens";
import { KeepOrder } from "@/components/notes/step-through";
import { Count } from "@/components/shell/count";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { listNotLinked, strongestFirst } from "@/lib/notes/not-linked";
import { fromNotLinked, notLinked } from "@/lib/notes/note-input";
import { countPrimitives, listTags } from "@/lib/notes/queries";
import { createClient } from "@/lib/supabase/server";
import { workspaceId } from "@/lib/supabase/signed-in";
import { visitTime } from "@/lib/visit";

// The count and the list read the same primitives once a request.
const readNotLinked = cache(async () => listNotLinked(await createClient()));

export async function NotLinkedCount() {
  return <Count all={(await readNotLinked()).length} />;
}

/**
 * Every primitive with no links (decision 0057), in the Primitives list's own
 * rows. A note opened from here opens with its suggestions showing, and steps
 * to the next one in this order.
 */
export async function NotLinkedList() {
  const supabase = await createClient();
  const [found, tags, essays] = await Promise.all([
    Promise.all([readNotLinked(), workspaceId(supabase)]).then(([notes, workspace]) =>
      notes.length ? strongestFirst(supabase, workspace, notes) : notes,
    ),
    listTags(supabase),
    inProgress(supabase),
  ]);
  if (!found.length) {
    if (!(await countPrimitives(supabase))) return <NoPrimitives />;
    return <ListEmpty action={<EmptyAction href="/notecards">Open Primitives</EmptyAction>}>Every primitive has a link.</ListEmpty>;
  }
  const items = found.map((note) => ({ ...noteItem(note, note.source), href: fromNotLinked(note.id) }));
  return (
    <>
      <KeepOrder ids={found.map((note) => note.id)} />
      <NoteRows label={notLinked.label} sections={[{ id: notLinked.from, items }]} now={await visitTime()} tags={tags} essays={essays} />
    </>
  );
}
