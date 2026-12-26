import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { NoteFrame } from "@/components/notes/note-frame";
import { BackToPiece, NoteScreen } from "@/components/notes/screens";
import { isUuid } from "@/lib/notes/note-input";
import { getNoteTitle } from "@/lib/notes/queries";
import { createClient } from "@/lib/supabase/server";
import { tabTitle } from "@/lib/tab-title";

/** The tab names the note. The tab is no reason to fail the page, so a note it cannot read is "Untitled". */
export async function generateMetadata({ params }: PageProps<"/notes/[id]">): Promise<Metadata> {
  const raw = (await params).id;
  if (!isUuid(raw)) notFound();
  const title = await getNoteTitle(await createClient(), raw.toLowerCase()).catch(() => "");
  // A note that is not there: the tab says so, as the page does.
  if (title === null) notFound();
  return { title: tabTitle(title || "Untitled") };
}

export default function NotePage({
  params,
  searchParams,
}: PageProps<"/notes/[id]">) {
  return (
    <>
      <Suspense>
        <BackToPiece searchParams={searchParams} />
      </Suspense>
      {/* The frame is in the page's prerendered shell, so it shows the moment the page is opened. */}
      <Suspense fallback={<NoteFrame />}>
        <NoteScreen params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}
