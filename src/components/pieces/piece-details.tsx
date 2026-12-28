import { SteppingStones } from "@/components/notes/stepping-stones";
import { Links } from "@/components/notes/links";
import { PanelPlace, SidePanel } from "@/components/shell/side-panel";
import { getLinksFrom, listTagsWithCounts } from "@/lib/notes/queries";
import { layoutStones, nearMax } from "@/lib/notes/stones";
import { getPieceTies } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";

import { essayPanels } from "./essay-panels";
import { PieceTags } from "./piece-tags";
import { pieceFrom } from "./screens";

/**
 * Beside every step of an essay, what stands beside a note (0060): the local
 * graph, the writer's tags, then what they linked it to. The graph holds what
 * the essay gathered too, after its links.
 */
export async function PieceDetails({ params }: { params: Promise<{ id: string }> }) {
  const piece = await pieceFrom(params);
  const supabase = await createClient();
  const [{ tags, linked }, allTags] = await Promise.all([getPieceTies(supabase, piece.id), listTagsWithCounts(supabase)]);
  const near = [...linked, ...piece.notes.filter((note) => !linked.some((one) => one.id === note.id)).map(({ id, title }) => ({ id, title }))];
  const farLinks = await getLinksFrom(
    supabase,
    near.slice(0, nearMax).map((note) => note.id),
  );
  return (
    <SidePanel name={essayPanels.details} title="Details" atFirst>
      {near.length > 0 && (
        <SteppingStones key={`stones-${piece.id}`} stones={layoutStones({ id: piece.id, title: piece.claim || "No claim yet" }, near, farLinks)} thing="atomic essay" bare piece />
      )}
      <PieceTags key={`tags-${piece.id}`} pieceId={piece.id} tags={tags} allTags={allTags} />
      <Links key={piece.id} noteId={piece.id} linked={linked} thing="atomic essay" piece />
    </SidePanel>
  );
}

/** Its place while it is read, so the page's column does not move when it comes. */
export function PieceDetailsPlace() {
  return <PanelPlace name={essayPanels.details} atFirst />;
}
