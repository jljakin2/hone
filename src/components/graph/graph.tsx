"use client";

import { WaypointsIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { settleMap } from "@/lib/graph/actions";
import { nameRegions } from "@/lib/graph/layout";
import { type Graph as GraphData, type Place, placeItems } from "@/lib/graph/graph";
import { cn } from "@/lib/utils";

import { GraphMap } from "./graph-map";
import { LookContext, lookOf } from "./look";
import { panelClass } from "./map-panels";

/** The ground, before there is a map to draw on it. */
export function MapSkeleton({ children }: { children?: React.ReactNode }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-muted p-6" aria-busy="true">
      {children}
    </div>
  );
}

/**
 * The whole graph as a map (decision 0041). Anything new since the map was
 * last open is given a place first, and saved; everything else is where it was.
 */
export function Graph(props: { graph: GraphData; places: Place[] }) {
  const look = lookOf(useSearchParams().get("look"));
  return (
    <LookContext value={look}>
      <div data-look={look} className="contents">
        <WholeGraph {...props} />
      </div>
    </LookContext>
  );
}

function WholeGraph({ graph, places: saved }: { graph: GraphData; places: Place[] }) {
  const [settled, setSettled] = useState<Place[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);

  const places = settled ?? saved;
  const placed = useMemo(() => new Set(places.map((place) => place.id)), [places]);
  const missing = graph.items.filter((item) => !placed.has(item.id)).length;
  // With more new than placed the map is about to be laid out again, so the old one is not shown first.
  const waiting = missing > places.length;

  useEffect(() => {
    if (!missing) return;
    let left = false;
    settleMap()
      .catch(() => ({ error: "" }))
      .then((result) => {
        if (left) return;
        if ("places" in result) setSettled(result.places);
        else setFailed(true);
      });
    return () => {
      left = true;
    };
  }, [missing, tries]);

  const items = useMemo(() => placeItems(graph, nameRegions(graph, places)), [graph, places]);

  const again = () => {
    setFailed(false);
    setTries((count) => count + 1);
  };

  if (!graph.items.length) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <WaypointsIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>Nothing on the map yet</EmptyTitle>
          <EmptyDescription>Your sources, primitives and atomic essays appear here, grouped by the tags they share.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link href="/import" className={cn(buttonVariants({ variant: "outline" }))}>
            Import a vault
          </Link>
        </EmptyContent>
      </Empty>
    );
  }
  if (waiting && failed) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>The map couldn’t be drawn</EmptyTitle>
          <EmptyDescription>Nothing is lost. Check your connection and try again.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            variant="outline"
            onClick={again}
          >
            Try again
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  if (waiting) {
    return (
      <MapSkeleton>
        <p role="status" className="text-sm text-muted-foreground">
          Drawing your map…
        </p>
      </MapSkeleton>
    );
  }
  return (
    <>
      <GraphMap items={items} tags={graph.tags} />
      {failed && (
        <div role="alert" className={cn(panelClass, "absolute inset-x-3 top-42 z-10 mx-auto flex w-fit max-w-full items-center gap-3 py-1.5 ps-3 pe-1.5 text-sm sm:top-18")}>
          <p className="text-pretty">{missing === 1 ? "1 new item isn’t" : `${missing} new items aren’t`} on the map yet.</p>
          <Button size="sm" variant="outline" onClick={again}>
            Try again
          </Button>
        </div>
      )}
    </>
  );
}
