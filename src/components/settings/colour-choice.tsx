"use client";

import { setGraphColours, useGraphColours } from "@/components/graph/graph-colours";
import { LayerMark } from "@/components/graph/shape";
import { Button } from "@/components/ui/button";
import { type Coloured, type Shade, shades } from "@/lib/graph/colours";
import type { Layer } from "@/lib/graph/graph";

const fills: Record<Shade, string> = {
  terracotta: "fill-shade-terracotta",
  olive: "fill-shade-olive",
  green: "fill-shade-green",
  blue: "fill-shade-blue",
  violet: "fill-shade-violet",
  rose: "fill-shade-rose",
  graphite: "fill-shade-graphite",
};

const names: Record<Shade, string> = {
  terracotta: "Terracotta",
  olive: "Olive",
  green: "Green",
  blue: "Blue",
  violet: "Violet",
  rose: "Rose",
  graphite: "Graphite",
};

/** What each has on the graph until the writer picks. */
const own: Record<Coloured, Shade | null> = { source: "graphite", primitive: null, essay: "terracotta" };

const marks: Record<Coloured, Layer> = { source: "source", primitive: "plain", essay: "essay" };

/** One thing's colour on the graph, picked among the shades, each shown in the shape it will have there. */
export function ColourChoice({ of, label, user }: { of: Coloured; label: string; user: string }) {
  const colours = useGraphColours(user);
  const now = colours[of] ?? own[of];
  const pick = (shade: Shade | null) => setGraphColours(user, { ...colours, [of]: shade === own[of] ? undefined : (shade ?? undefined) });
  return (
    <div role="group" aria-label={`${label} colour`} className="flex max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-0.5">
      {own[of] === null && (
        <Button variant="segment" size="tap" aria-pressed={now === null} onClick={() => pick(null)} className="md:h-7">
          By kind
        </Button>
      )}
      {shades.map((shade) => (
        <Button
          key={shade}
          variant="segment"
          size="icon-tap"
          aria-pressed={now === shade}
          aria-label={names[shade]}
          title={names[shade]}
          onClick={() => pick(shade)}
          className="md:size-7"
        >
          <LayerMark layer={marks[of]} className={fills[shade]} />
        </Button>
      ))}
    </div>
  );
}

/** Puts every colour back to Hone's own. */
export function ResetColours({ user }: { user: string }) {
  const changed = Object.values(useGraphColours(user)).some(Boolean);
  return (
    <Button variant="outline" size="tap" disabled={!changed} onClick={() => setGraphColours(user, {})}>
      Reset
    </Button>
  );
}
