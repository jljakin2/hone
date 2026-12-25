import { Crumb } from "@/components/shell/crumb";
import { isUuid } from "@/lib/notes/note-input";
import { createClient } from "@/lib/supabase/server";

const lists = {
  inbox: { href: "/inbox", label: "Inbox" },
  source: { href: "/sources", label: "Sources" },
  atomic_essay: { href: "/essays", label: "Atomic Essays" },
  primitive: { href: "/notecards", label: "Primitives" },
};

/** The list an open note is kept in, as the way back to it. Nothing for a note that cannot be read. */
export async function NoteCrumb({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id.toLowerCase();
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("notes").select("kind, in_inbox").eq("id", id).maybeSingle();
  if (!data) return null;
  const list = data.in_inbox
    ? lists.inbox
    : data.kind === "source" || data.kind === "atomic_essay"
      ? lists[data.kind]
      : lists.primitive;
  return <Crumb href={list.href}>{list.label}</Crumb>;
}
