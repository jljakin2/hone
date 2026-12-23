import { RememberEmbeds } from "@/components/editor/remember-embeds";
import { listPile } from "@/lib/notes/pile";
import { createClient } from "@/lib/supabase/server";
import { workspaceId } from "@/lib/supabase/signed-in";
import { embedsOnOpen } from "@/lib/vault/embeds";

import { Pile, PileFromServer } from "./pile";

// The data-reading part of the inbox. The page puts it in Suspense inside the
// Pile, so the heading, Add and the capture never wait for it.

export async function InboxPile() {
  const supabase = await createClient();
  const [cards, workspace] = await Promise.all([listPile(supabase), workspaceId(supabase)]);
  return <PileFromServer initial={cards} workspaceId={workspace} />;
}

/** One capture on its own note's page, with the images its words embed, so they are drawn from the first paint. */
export async function InboxCard({ id }: { id: string }) {
  const supabase = await createClient();
  const [cards, workspace] = await Promise.all([listPile(supabase, { id }), workspaceId(supabase)]);
  const opened = cards[0] ? await embedsOnOpen(supabase, workspace, cards[0].sourcePath ?? null, cards[0].body) : null;
  return (
    <>
      {opened && <RememberEmbeds scope={cards[0].sourcePath ?? ""} opened={opened} />}
      <Pile initial={cards} workspaceId={workspace} alone />
    </>
  );
}
