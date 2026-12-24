"use server";

import { signedInClient, workspaceId } from "@/lib/supabase/signed-in";

export type MovedPlace = { id: string; x: number; y: number; piece: boolean };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const edge = 100000;

/**
 * Keeps where everything sits on the graph, so it opens next time as it was
 * left. The database takes only places for the writer's own notes and atomic
 * essays, and drops any for one that has gone since.
 */
export async function saveMapPlaces(places: MovedPlace[]): Promise<{ ok: true } | { error: string }> {
  const supabase = await signedInClient();
  if (!Array.isArray(places) || places.length > 20000) return { error: "The graph's layout couldn't be kept." };
  const sent = places
    .filter((place) => typeof place?.id === "string" && uuid.test(place.id) && Number.isFinite(place.x) && Number.isFinite(place.y))
    .map(({ id, x, y, piece }) => ({
      note_id: piece ? null : id,
      piece_id: piece ? id : null,
      x: Math.min(edge, Math.max(-edge, x)),
      y: Math.min(edge, Math.max(-edge, y)),
    }));
  try {
    const { error } = await supabase.rpc("save_map_places", { p_workspace_id: await workspaceId(supabase), p_places: sent });
    if (error) throw error;
    return { ok: true };
  } catch {
    return { error: "The graph's layout couldn't be kept." };
  }
}
