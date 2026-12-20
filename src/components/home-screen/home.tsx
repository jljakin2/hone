import { ListSkeleton } from "@/components/notes/list-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { countInbox, listNotes, listRecentNotes } from "@/lib/notes/queries";
import { hasPieces, listPieces } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";

import { FirstSteps, HomeView } from "./home-view";

/** Home's data, read in one go. A writer with nothing at all gets a first step instead. */
export async function Home() {
  const supabase = await createClient();
  const [pieces, inboxCount, inboxNotes, recent] = await Promise.all([
    listPieces(supabase, { limit: 6, inProgress: true }),
    countInbox(supabase),
    listNotes(supabase, { section: "inbox", limit: 3 }),
    listRecentNotes(supabase, 5),
  ]);

  // A writer whose pieces are all done is not new.
  if (!pieces.length && !inboxCount && !recent.length && !(await hasPieces(supabase))) return <FirstSteps />;
  return <HomeView pieces={pieces} inbox={{ count: inboxCount, notes: inboxNotes }} recent={recent} />;
}

export function HomeSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-10">
      <div className="flex flex-col gap-4 rounded-xl border p-5">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-44" />
      </div>
      <ListSkeleton />
    </div>
  );
}
