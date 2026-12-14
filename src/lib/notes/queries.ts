import type { createClient } from "@/lib/supabase/server";

import { isKind, type Kind } from "./kinds";

type Client = Awaited<ReturnType<typeof createClient>>;

export type Tag = { id: string; name: string };

export type NoteSummary = {
  id: string;
  title: string;
  kind: Kind | null;
  createdAt: string;
  tags: Tag[];
};

export type Note = NoteSummary & {
  body: string;
  source: string | null;
  inInbox: boolean;
};

export type NoteFilters = {
  section: "inbox" | "notecards";
  kind?: Kind;
  tagId?: string;
  search?: string;
};

type TagRows = { tags: Tag | null }[];

function tagsOf(rows: TagRows): Tag[] {
  return rows
    .flatMap((row) => (row.tags ? [row.tags] : []))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Row-level security limits every query here to the signed-in person's workspace.

export async function listNotes(supabase: Client, filters: NoteFilters): Promise<NoteSummary[]> {
  // `tagged` is a second, filtering join, so `tags` still lists every tag on the note.
  let query = supabase
    .from("notes")
    .select(
      filters.tagId
        ? "id, title, kind, created_at, tags:note_tags(tags(id, name)), tagged:note_tags!inner(tag_id)"
        : "id, title, kind, created_at, tags:note_tags(tags(id, name))",
    )
    .eq("in_inbox", filters.section === "inbox")
    .order("created_at", { ascending: false });

  if (filters.kind) query = query.eq("kind", filters.kind);
  if (filters.tagId) query = query.eq("tagged.tag_id", filters.tagId);
  if (filters.search) {
    query = query.textSearch("search", filters.search, { type: "websearch", config: "english" });
  }

  const { data, error } = await query.overrideTypes<
    { id: string; title: string; kind: string | null; created_at: string; tags: TagRows }[],
    { merge: false }
  >();
  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    title: row.title,
    kind: isKind(row.kind) ? row.kind : null,
    createdAt: row.created_at,
    tags: tagsOf(row.tags),
  }));
}

export async function getNote(supabase: Client, id: string): Promise<Note | null> {
  const { data, error } = await supabase
    .from("notes")
    .select("id, title, kind, source, body, in_inbox, created_at, tags:note_tags(tags(id, name))")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    title: data.title,
    kind: isKind(data.kind) ? data.kind : null,
    source: data.source,
    body: data.body,
    inInbox: data.in_inbox,
    createdAt: data.created_at,
    tags: tagsOf(data.tags),
  };
}

export async function listTags(supabase: Client): Promise<Tag[]> {
  const { data, error } = await supabase.from("tags").select("id, name").order("name");
  if (error) throw error;
  return data;
}
