// The colours the writer has picked for the graph, in place of Hone's own.
// Kept in this browser under the writer they are for, as the theme is kept.

export const shades = ["terracotta", "amber", "green", "blue", "violet", "rose", "graphite"] as const;

/** A shade is a token of globals.css, one value in the light and one in the dark. */
export type Shade = (typeof shades)[number];

/** What can be given a colour: the three things Hone keeps. */
export type Coloured = "source" | "primitive" | "essay";

export type GraphColours = Partial<Record<Coloured, Shade>>;

/** The tokens each sets. A primitive's kinds have a colour each until they are given one between them. */
const tokens: Record<Coloured, string[]> = {
  source: ["--graph-source"],
  primitive: ["--graph-idea", "--graph-question", "--graph-quote", "--graph-story", "--graph-experiment", "--graph-plain"],
  essay: ["--graph-essay"],
};
const coloured = Object.keys(tokens) as Coloured[];

/** Reads a kept choice, leaving out anything that is not one of the shades. */
export function parseColours(raw: string | null): GraphColours {
  let kept: unknown = null;
  try {
    kept = JSON.parse(raw ?? "null");
  } catch {
    // Not a choice this made.
  }
  if (!kept || typeof kept !== "object") return {};
  const found = kept as Record<string, unknown>;
  return Object.fromEntries(coloured.flatMap((one) => (shades.some((shade) => shade === found[one]) ? [[one, found[one]]] : [])));
}

/** Paints with these colours. The graph sees the page's style change and draws itself again. */
export function paintColours(colours: GraphColours, root = document.documentElement) {
  for (const one of coloured) {
    for (const token of tokens[one]) {
      if (colours[one]) root.style.setProperty(token, `var(--shade-${colours[one]})`);
      else root.style.removeProperty(token);
    }
  }
}
