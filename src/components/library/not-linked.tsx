import { cache } from "react";

import { LeftUnlinkedLink, LeftUnlinkedRows } from "@/components/library/left-unlinked";
import { NoPrimitives } from "@/components/library/new-primitive";
import { inProgress, noteItem } from "@/components/library/screens";
import { UnlinkedDesk } from "@/components/library/unlinked-desk";
import { deskClass, listPaneClass } from "@/components/library/unlinked-frame";
import { Count } from "@/components/shell/count";
import { RowsSkeleton } from "@/components/shell/row";
import { listNotLinked, strongestFirst } from "@/lib/notes/not-linked";
import { fromNotLinked } from "@/lib/notes/note-input";
import { countPrimitives, listTags } from "@/lib/notes/queries";
import { createClient } from "@/lib/supabase/server";
import { workspaceId } from "@/lib/supabase/signed-in";
import { visitTime } from "@/lib/visit";

// The counts and the lists read the same primitives once a request.
const readNotLinked = cache(async () => listNotLinked(await createClient()));

export async function NotLinkedCount() {
  return <Count all={(await readNotLinked()).toLink.length} />;
}

export async function LeftCount() {
  return <Count all={(await readNotLinked()).left.length} />;
}

export async function LeftLink() {
  return <LeftUnlinkedLink count={(await readNotLinked()).left.length} />;
}

/** The page's place before its list has come. */
export function NotLinkedSkeleton() {
  return (
    <div className={deskClass}>
      <div className={listPaneClass}>
        <RowsSkeleton />
      </div>
    </div>
  );
}

/**
 * Every primitive with no links but those left unlinked (decisions 0057 and
 * 0058), the strongest candidates first. A note opened from here opens with
 * its suggestions showing, and steps to the next one in this order.
 */
export async function NotLinkedList() {
  const supabase = await createClient();
  const [found, tags, essays] = await Promise.all([
    Promise.all([readNotLinked(), workspaceId(supabase)]).then(([{ toLink }, workspace]) =>
      toLink.length ? strongestFirst(supabase, workspace, toLink) : toLink,
    ),
    listTags(supabase),
    inProgress(supabase),
  ]);
  const none = !found.length && !(await countPrimitives(supabase)) ? <NoPrimitives /> : null;
  const rows = found.map((note) => ({ ...noteItem(note, note.source), href: fromNotLinked(note.id) }));
  return <UnlinkedDesk rows={rows} now={await visitTime()} tags={tags} essays={essays} none={none} />;
}

/** The ones the writer has left unlinked, the last changed first. */
export async function LeftUnlinkedList() {
  const { left } = await readNotLinked();
  return <LeftUnlinkedRows rows={left.map((note) => noteItem(note, note.source))} now={await visitTime()} />;
}
