"use client";

import { useMemo } from "react";

import { LoadingMark } from "@/components/brand/logo";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { type Graph as GraphData, type Place, placeItems } from "@/lib/graph/graph";

import { GraphMap } from "./graph-map";

/** The ground, before there is a graph to draw on it. */
export function MapSkeleton({ children }: { children?: React.ReactNode }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-graph-board p-6" aria-busy="true">
      {children ?? (
        // Said only if the graph is slow to come, so a quick one never blinks words.
        <LoadingMark>
          <p role="status" className="text-ui text-muted-foreground">
            Loading the graph
          </p>
        </LoadingMark>
      )}
    </div>
  );
}

/**
 * The whole graph (decision 0041): Obsidian's, with its complaints answered.
 * Everything is where it was left; anything new since comes in beside what it
 * is linked to.
 */
export function Graph({ graph, places }: { graph: GraphData; places: Place[] }) {
  const items = useMemo(() => placeItems(graph, places), [graph, places]);

  if (!graph.items.length) {
    return (
      <ListEmpty centred action={<EmptyAction href="/import">Import a vault</EmptyAction>}>
        Your sources, primitives and atomic essays appear here, with a line for every link between them.
      </ListEmpty>
    );
  }
  return <GraphMap items={items} tags={graph.tags} />;
}
