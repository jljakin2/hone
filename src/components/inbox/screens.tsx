import { Skeleton } from "@/components/ui/skeleton";
import { listPile } from "@/lib/notes/pile";
import { createClient } from "@/lib/supabase/server";
import { workspaceId } from "@/lib/supabase/signed-in";

import { Pile, PileFromServer } from "./pile";

// The data-reading part of the inbox. The page puts it in Suspense inside the
// Pile, so the empty space to write in never waits for it.

export async function InboxPile() {
  const supabase = await createClient();
  const [cards, workspace] = await Promise.all([listPile(supabase), workspaceId(supabase)]);
  return <PileFromServer initial={cards} workspaceId={workspace} />;
}

/** One capture on its own note's page. */
export async function InboxCard({ id }: { id: string }) {
  const supabase = await createClient();
  const [cards, workspace] = await Promise.all([listPile(supabase, { id }), workspaceId(supabase)]);
  return <Pile initial={cards} workspaceId={workspace} alone />;
}

/** The pile's place while it loads: held still, no animation. */
export function PileSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
        <Skeleton className="h-28" still />
        <Skeleton className="h-44" still />
        <Skeleton className="h-20" still />
      </div>
    </div>
  );
}
