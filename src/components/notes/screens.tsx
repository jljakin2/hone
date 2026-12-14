import { notFound } from "next/navigation";

import { DeleteNote } from "@/components/notes/delete-note";
import { NoteEditor } from "@/components/notes/note-editor";
import { NoteFilters } from "@/components/notes/note-filters";
import { NoteList } from "@/components/notes/note-list";
import { TagPicker } from "@/components/notes/tag-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { deleteNote, updateNote } from "@/lib/notes/actions";
import { isKind } from "@/lib/notes/kinds";
import { isUuid, param } from "@/lib/notes/note-input";
import { getNote, listNotes, listTags } from "@/lib/notes/queries";
import { createClient } from "@/lib/supabase/server";

// The data-reading parts of the note screens. Each page wraps one in Suspense.

export async function InboxNotes() {
  const supabase = await createClient();
  const notes = await listNotes(supabase, { section: "inbox" });
  return <NoteList notes={notes} empty="Nothing waiting. Jot a note above." />;
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function Notecards({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const kind = param(params.kind);
  const tagId = param(params.tag);

  const supabase = await createClient();
  const tags = await listTags(supabase);
  const current = {
    kind: isKind(kind) ? kind : undefined,
    // A tag that is not one of the writer's, or no longer exists, is no filter.
    tagId: tags.some((tag) => tag.id === tagId) ? tagId : undefined,
    search: param(params.q),
  };
  const notes = await listNotes(supabase, { section: "notecards", ...current });
  const filtered = Boolean(current.kind || current.tagId || current.search);

  return (
    <div className="flex flex-col gap-3">
      <NoteFilters tags={tags} current={current} />
      <NoteList
        notes={notes}
        empty={filtered ? "No notes match." : "No notecards yet. File a note from the inbox, or make a new one."}
      />
    </div>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export async function NoteScreen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const [note, tags] = await Promise.all([getNote(supabase, id), listTags(supabase)]);
  if (!note) notFound();

  return (
    <>
      <h1 className="sr-only">{note.title}</h1>
      <NoteEditor
        // Another note's id means another note: start the form afresh.
        key={note.id}
        note={note}
        action={updateNote.bind(null, note.id)}
        properties={
          <>
            <dt className="text-muted-foreground">Added</dt>
            <dd>
              <time dateTime={note.createdAt}>{dateFormat.format(new Date(note.createdAt))}</time>
            </dd>
            <dt id="note-tags-label" className="self-start pt-1.5 text-muted-foreground">
              Tags
            </dt>
            <dd>
              <TagPicker noteId={note.id} noteTags={note.tags} allTags={tags} labelledBy="note-tags-label" />
            </dd>
          </>
        }
        footer={
          <DeleteNote
            title={note.title}
            action={deleteNote.bind(null, note.id, note.inInbox ? "/inbox" : "/notecards")}
          />
        }
      />
    </>
  );
}

export function NoteSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
