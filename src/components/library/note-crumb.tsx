import { PrimitiveCrumb } from "@/components/library/primitive-crumb";
import { Crumb } from "@/components/shell/crumb";
import { noteLabel } from "@/lib/notes/label";
import { isUuid } from "@/lib/notes/note-input";
import { createClient } from "@/lib/supabase/server";

/** The title's field on a note's page. */
const noteTitleField = '[data-page-body] [aria-label="Title"]';

const lists = {
  inbox: { href: "/inbox", label: "Inbox" },
  source: { href: "/sources", label: "Sources" },
  atomic_essay: { href: "/essays", label: "Atomic Essays" },
};

/** The list an open note is kept in, as the way back to it, then the note's title. Nothing for a note that cannot be read. */
export async function NoteCrumb({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id.toLowerCase();
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("notes").select("kind, in_inbox, title, body").eq("id", id).maybeSingle();
  if (!data) return null;
  const list = data.in_inbox
    ? lists.inbox
    : data.kind === "source" || data.kind === "atomic_essay"
      ? lists[data.kind]
      : null;
  if (!list) return <PrimitiveCrumb title={data.title} follow={noteTitleField} />;
  return (
    // A capture has no title of its own until it is filed: its first line stands for one.
    <Crumb onPage href={list.href} title={data.in_inbox ? noteLabel(data) : data.title} follow={data.in_inbox ? undefined : noteTitleField}>
      {list.label}
    </Crumb>
  );
}
