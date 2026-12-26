"use client";

import { usePathname } from "next/navigation";

import { NoteFrame } from "@/components/notes/note-frame";
import { NoteBarEnd } from "@/components/notes/note-bar-end";
import { PageBar, PageBody } from "@/components/shell/page";

/**
 * The page while the writer's session is read: for a note the note's own
 * frame under its bar, where the note will be, and for every other page the
 * empty bar.
 */
export function PageSkeletonByPath({ page }: { page: React.ReactNode }) {
  const pathname = usePathname();
  if (!pathname.startsWith("/notes/")) return page;
  return (
    <>
      <PageBar type="wide" heading={false} title="">
        <NoteBarEnd />
      </PageBar>
      <PageBody type="canvas">
        <NoteFrame />
      </PageBody>
    </>
  );
}
