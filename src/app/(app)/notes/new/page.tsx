import type { Metadata } from "next";

import { NoteEditor } from "@/components/notes/note-editor";
import { createNote } from "@/lib/notes/actions";

export const metadata: Metadata = { title: "New note · Hone" };

export default function NewNotePage() {
  return (
    <>
      <h1 className="sr-only">New note</h1>
      <NoteEditor action={createNote} />
    </>
  );
}
