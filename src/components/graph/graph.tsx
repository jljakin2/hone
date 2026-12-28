"use client";

import { useMemo } from "react";

import { LoadingMark } from "@/components/brand/logo";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { type Graph as GraphData, pairOf, type Place, placeItems } from "@/lib/graph/graph";

import { GraphMap } from "./graph-map";
import { LinkToasts } from "./link-toasts";
import { useLinks } from "./use-links";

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
 * is linked to. The writer links two notes on it by hand (decision 0061).
 */
export function Graph({ graph, places }: { graph: GraphData; places: Place[] }) {
  const { shown, fresh, change } = useLinks(graph);
  const items = useMemo(() => placeItems(shown, places), [shown, places]);
  const ties = useMemo(() => new Set(graph.ties.map((pair) => pair.join())), [graph]);

  if (!graph.items.length) {
    return (
      <ListEmpty centred plant="sprig" action={<EmptyAction href="/import">Import a vault</EmptyAction>}>
        Your sources, primitives and atomic essays appear here, with a line for every link between them.
      </ListEmpty>
    );
  }
  return (
    <>
      <GraphMap
        items={items}
        tags={graph.tags}
        read={places}
        tied={(a, b) => ties.has(pairOf(a.id, b.id).join())}
        fresh={fresh}
        onLink={(a, b) => change(true, a, b)}
        onUnlink={(a, b) => change(false, a, b)}
      />
      <LinkToasts />
    </>
  );
}
