"use server";

import { signedInClient, workspaceId } from "@/lib/supabase/signed-in";

import type { Place } from "./graph";
import { settle } from "./layout";
import { getGraph, getPlaces } from "./queries";

/**
 * Gives every item without a place on the map one, and says where everything
 * then sits. Read back from the database, so two tabs that open the map
 * together show the same one.
 */
export async function settleMap(): Promise<{ places: Place[] } | { error: string }> {
  const supabase = await signedInClient();
  try {
    const [graph, places] = await Promise.all([getGraph(supabase), getPlaces(supabase)]);
    const added = settle(graph, places);
    if (!added.length) return { places };
    const pieces = new Set(graph.items.filter((item) => item.piece).map((item) => item.id));
    const { error } = await supabase.rpc("save_map_places", {
      p_workspace_id: await workspaceId(supabase),
      p_places: added.map(({ id, regionId, x, y }) => ({
        note_id: pieces.has(id) ? null : id,
        piece_id: pieces.has(id) ? id : null,
        region_tag_id: regionId,
        x,
        y,
      })),
    });
    if (error) throw error;
    return { places: await getPlaces(supabase) };
  } catch {
    return { error: "The map couldn't be drawn." };
  }
}
