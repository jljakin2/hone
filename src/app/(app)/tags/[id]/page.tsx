import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { TagPaneSkeleton } from "@/components/tags/tag-pane";
import { TagScreen } from "@/components/tags/tags-screen";
import { isUuid } from "@/lib/notes/note-input";
import { getTagged } from "@/lib/notes/queries";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata({ params }: PageProps<"/tags/[id]">): Promise<Metadata> {
  const id = (await params).id.toLowerCase();
  // A tag that is not there: the tab says so, as the page does.
  if (!isUuid(id) || !(await getTagged(await createClient(), id).catch(() => true))) notFound();
  return { title: "Tag · Hone" };
}

export default function TagPage({ params }: PageProps<"/tags/[id]">) {
  return (
    <Suspense fallback={<TagPaneSkeleton />}>
      <TagScreen params={params} />
    </Suspense>
  );
}
