"use client";

import { WaypointsIcon } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { type Graph as GraphData, type Place, placeItems } from "@/lib/graph/graph";
import { cn } from "@/lib/utils";

import { GraphMap } from "./graph-map";

/** The ground, before there is a graph to draw on it. */
export function MapSkeleton({ children }: { children?: React.ReactNode }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-graph-board p-6" aria-busy="true">
      {children}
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
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <WaypointsIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>Nothing on the graph yet</EmptyTitle>
          <EmptyDescription>Your sources, primitives and atomic essays appear here, with a line for every link between them.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link href="/import" className={cn(buttonVariants({ variant: "outline" }))}>
            Import a vault
          </Link>
        </EmptyContent>
      </Empty>
    );
  }
  return <GraphMap items={items} tags={graph.tags} />;
}
