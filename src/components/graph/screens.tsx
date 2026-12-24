import { getGraph, getPlaces } from "@/lib/graph/queries";
import { createClient } from "@/lib/supabase/server";

import { Graph } from "./graph";

export async function GraphScreen() {
  const supabase = await createClient();
  const [graph, places] = await Promise.all([getGraph(supabase), getPlaces(supabase)]);
  return <Graph graph={graph} places={places} />;
}
