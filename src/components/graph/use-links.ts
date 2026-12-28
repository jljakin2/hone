"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { type Graph, type GraphLink, pairOf, type PlacedItem } from "@/lib/graph/graph";
import { type LinkMade, type LinkResult, linkNotes, unlinkNotes } from "@/lib/notes/actions";

import { offerLinkUndo, sayLink } from "./link-toasts";

/** `made` is what a link being put back was, once its removal has said. */
type Change = { pair: GraphLink; on: boolean; made?: Promise<LinkMade | undefined> };
type Saved = LinkResult & { already?: true; made?: LinkMade };
type Changes = { graph: Graph; made: Change[]; saved: Change[] };

/** The graph with the links the writer has made and removed on it since it was read. */
function withChanges(graph: Graph, made: Change[]): Graph {
  if (!made.length) return graph;
  const links = new Map(graph.links.map((pair) => [pair.join(), pair]));
  for (const { pair, on } of made) {
    if (on) links.set(pair.join(), pair);
    else links.delete(pair.join());
  }
  return { ...graph, links: [...links.values()] };
}

/**
 * Links made and removed by hand on the graph. Each shows at once and is saved
 * behind, by the same actions as on a note's page; one that fails is taken
 * back and says so. The page is not read again until the writer leaves it.
 */
export function useLinks(graph: Graph) {
  const router = useRouter();
  const [changes, setChanges] = useState<Changes>({ graph, made: [], saved: [] });
  // Read again from the server: what was saved is in it, or has been changed elsewhere since.
  if (changes.graph !== graph) setChanges({ graph, made: changes.made.filter((one) => !changes.saved.includes(one)), saved: [] });
  const shown = useMemo(() => withChanges(graph, changes.made), [graph, changes.made]);

  // Both ends of each link made here and not removed again.
  const fresh = useMemo(() => {
    const now = new Map(changes.made.map(({ pair, on }) => [pair.join(), { pair, on }]));
    return new Set([...now.values()].flatMap(({ pair, on }) => (on ? pair : [])));
  }, [changes.made]);

  const last = useRef<Promise<unknown> | null>(null);
  useEffect(
    () => () => {
      // The pages this browser has kept were read before these links were made.
      void last.current?.then(() => router.refresh());
      last.current = null;
    },
    [router],
  );

  async function save(one: Change) {
    setChanges((now) => ({ ...now, made: [...now.made, one] }));
    const act = async (): Promise<Saved> => (one.on ? linkNotes(...one.pair, true, await one.made) : unlinkNotes(...one.pair, true));
    const saving = act().catch((): Saved => ({ error: "That didn't save. Try again." }));
    last.current = Promise.all([last.current, saving]);
    const result = await saving;
    setChanges((now) => (result.error ? { ...now, made: now.made.filter((other) => other !== one) } : { ...now, saved: [...now.saved, one] }));
    return result;
  }

  function change(on: boolean, a: PlacedItem, b: PlacedItem) {
    const pair = pairOf(a.id, b.id);
    const offer = () =>
      offerLinkUndo(on ? `Linked to “${b.title}”` : "Link removed", on ? a.title : `“${a.title}” and “${b.title}”`, async () => {
        const { error } = await save({ pair, on: !on, made: on ? undefined : saving.then(({ made }) => made) });
        if (!error) return;
        sayLink(error);
        offer();
      });
    const withdraw = offer();
    const saving = save({ pair, on });
    void saving.then(({ error, already }) => {
      if (!error && !already) return;
      // Linked in another tab, it is not this page's to take back.
      withdraw();
      sayLink(error ?? "Already linked");
    });
  }

  return { shown, fresh, change };
}
