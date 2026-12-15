// The order of a piece, read only from the arrows the writer drew on the board.
// Where the arrows leave something open, it says so instead of choosing.
// Plain data: the board draws it, and the writing step can read it later.

export type PlacedCard = { id: string; x: number; y: number };
export type BoardArrow = { id: string; from: string; to: string };

export type OrderItem = {
  cardId: string;
  /** "2" on the main line; under a branch, the number of the card its arrow comes from, extended: "2.1", "2.1.1". */
  number: string;
  /** 0 for the main line, one more for each level it sits under. */
  depth: number;
  /** The other cards with an arrow to this one. It is listed under the last of them. */
  alsoFollows: string[];
};

export type OrderProblem =
  /** More than one card starts a flow. The flows are listed by where they start. */
  | { kind: "flows"; starts: string[] }
  /** A card has arrows to several cards. They are listed by where they sit. */
  | { kind: "branch"; after: string; cards: string[] }
  /** Separate flows meet at a card. They are listed by where they start, and the card after them. */
  | { kind: "join"; at: string; from: string[] }
  /** Arrows go round in a circle. These cards are not numbered. */
  | { kind: "loop"; cycle: string[]; cards: string[] };

export type BoardOrder = {
  items: OrderItem[];
  problems: OrderProblem[];
  /** Cards on the board with no arrows, top to bottom. */
  unconnected: string[];
};

export function readOrder(cards: PlacedCard[], arrows: BoardArrow[]): BoardOrder {
  const place = new Map(cards.map((card) => [card.id, card]));
  // Top to bottom, then left to right: how the writer reads the board.
  const byPlace = (a: string, b: string) => {
    const [p, q] = [place.get(a), place.get(b)] as [PlacedCard, PlacedCard];
    return p.y - q.y || p.x - q.x;
  };

  const live = arrows.filter((arrow) => place.has(arrow.from) && place.has(arrow.to));
  const out = new Map<string, string[]>();
  const into = new Map<string, string[]>();
  for (const { from, to } of live) {
    out.set(from, [...(out.get(from) ?? []), to]);
    into.set(to, [...(into.get(to) ?? []), from]);
  }

  const loops = circles(cards.map((card) => card.id), out).map((group) => group.sort(byPlace));
  const inLoop = new Set(loops.flat());
  const next = (id: string) => (out.get(id) ?? []).filter((to) => !inLoop.has(to)).sort(byPlace);
  const before = (id: string) => (into.get(id) ?? []).filter((from) => !inLoop.has(from));

  const joined = new Set(live.flatMap((arrow) => [arrow.from, arrow.to]));
  const unconnected = cards
    .map((card) => card.id)
    .filter((id) => !joined.has(id))
    .sort(byPlace);
  const starts = [...joined].filter((id) => !inLoop.has(id) && !before(id).length).sort(byPlace);

  const items: OrderItem[] = [];
  const noted: OrderProblem[] = [];
  // A card is listed once every card with an arrow into it is, under the last of them.
  const waiting = new Map<string, number>();
  for (const { to } of live) if (!inLoop.has(to)) waiting.set(to, before(to).length);
  const parentOf = new Map<string, string>();
  // Which flow each card belongs to, by the start it came from; flows that meet become one.
  const flow = new Map<string, string>();
  const merged = new Map<string, string>();
  const root = (start: string): string => {
    const up = merged.get(start);
    return up ? root(up) : start;
  };
  let top = 0;

  function list(card: string, number: string) {
    const parents = before(card);
    const flows = [...new Set(parents.map((id) => root(flow.get(id) as string)))];
    if (flows.length > 1) {
      const meeting = items.map((item) => item.cardId).filter((id) => parents.includes(id));
      noted.push({ kind: "join", at: card, from: meeting });
      for (const other of flows.slice(1)) merged.set(other, flows[0]);
    }
    flow.set(card, flows[0] ?? card);
    items.push({ cardId: card, number, depth: number.split(".").length - 1, alsoFollows: [] });

    const ready = next(card).filter((id) => {
      const left = (waiting.get(id) ?? 0) - 1;
      waiting.set(id, left);
      if (left === 0) parentOf.set(id, card);
      return left === 0;
    });
    if (ready.length > 1) noted.push({ kind: "branch", after: card, cards: ready });
    // One way on carries the main line on; anything else sits under this card.
    const nest = ready.length > 1 || number.includes(".");
    ready.forEach((id, index) => list(id, nest ? `${number}.${index + 1}` : String(++top)));
  }

  for (const start of starts) list(start, String(++top));

  const listed = items.map((item) => item.cardId);
  for (const item of items) {
    item.alsoFollows = before(item.cardId)
      .filter((id) => id !== parentOf.get(item.cardId))
      .sort((a, b) => listed.indexOf(a) - listed.indexOf(b));
  }

  const apart = starts.filter((start) => root(start) === start);
  const problems: OrderProblem[] = [
    ...(apart.length > 1 ? [{ kind: "flows" as const, starts: apart }] : []),
    ...noted,
    ...loops.map((group) => ({ kind: "loop" as const, cycle: cycleThrough(group, out), cards: group })),
  ];
  return { items, problems, unconnected };
}

/** Groups of two or more cards that reach each other by arrows (Tarjan's algorithm). */
function circles(ids: string[], out: Map<string, string[]>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const groups: string[][] = [];

  function visit(id: string) {
    index.set(id, index.size);
    low.set(id, index.get(id) as number);
    stack.push(id);
    onStack.add(id);
    for (const to of out.get(id) ?? []) {
      if (!index.has(to)) {
        visit(to);
        low.set(id, Math.min(low.get(id) as number, low.get(to) as number));
      } else if (onStack.has(to)) {
        low.set(id, Math.min(low.get(id) as number, index.get(to) as number));
      }
    }
    if (low.get(id) === index.get(id)) {
      const group: string[] = [];
      let top: string;
      do {
        top = stack.pop() as string;
        onStack.delete(top);
        group.push(top);
      } while (top !== id);
      if (group.length > 1) groups.push(group);
    }
  }

  for (const id of ids) if (!index.has(id)) visit(id);
  return groups;
}

/** One way round a loop, from its first card back to it, for the writer to read. */
function cycleThrough(group: string[], out: Map<string, string[]>): string[] {
  const members = new Set(group);
  const start = group[0];
  const path = [start];
  const tried = new Set([start]);

  function walk(id: string): boolean {
    for (const to of out.get(id) ?? []) {
      if (to === start) return true;
      if (!members.has(to) || tried.has(to)) continue;
      tried.add(to);
      path.push(to);
      if (walk(to)) return true;
      path.pop();
    }
    return false;
  }

  walk(start);
  return [...path, start];
}
