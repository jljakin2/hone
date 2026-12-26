"use client";

import "@xyflow/react/style.css";

import {
  Background,
  BackgroundVariant,
  type Connection,
  ConnectionMode,
  type Edge,
  getNodesBounds,
  MarkerType,
  type OnEdgesChange,
  type OnNodesChange,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  useViewport,
} from "@xyflow/react";
import {
  MaximizeIcon,
  MinusIcon,
  PlusIcon,
  StickyNoteIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { SidePanel, usePanel } from "@/components/shell/side-panel";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { useIsMobile } from "@/hooks/use-mobile";

import { drawArrow, moveCard, placeCard, removeArrow, returnToTray } from "@/lib/pieces/board-actions";
import { type BoardArrow, readOrder } from "@/lib/pieces/board-order";

import { ArrangeOrder, problemCards, problemText } from "./arrange-order";
import { ArrangeTray, trayDragType } from "./arrange-tray";
import { holdLeaving, saveInOrder } from "./attempt";
import {
  type ArrangeItem,
  BoardCard,
  BoardContext,
  CardActions,
  type CardNode,
  cardName,
  itemKey,
} from "./board-card";
import { essayPanels } from "./essay-bar";
import { OrderEdge } from "./order-edge";

export type PlacedCard = { id: string; item: ArrangeItem; x: number; y: number };

type ArrangeProps = {
  pieceId: string;
  /** Every idea and gathered note of the piece, placed or not. */
  items: ArrangeItem[];
  cards: PlacedCard[];
  arrows: BoardArrow[];
};

const nodeTypes = { card: BoardCard };
const edgeTypes = { order: OrderEdge };

// How long a card sits still before its new spot is saved, so arrow-key steps save once.
const settle = 400;
// About half a card, so a dropped card lands under the pointer.
const cardOffset = { x: 112, y: 28 };
// The room a new card takes until it is measured: 14rem wide, a few lines tall, and a gap.
const cardRoom = { width: 224, height: 112, gap: 24 };
// The space around the cards when the board shows some of them.
const fitOptions = { maxZoom: 1, padding: "8%" } as const;
// However the board frames itself (as it opens, on Fit, when the order takes
// its side of the page) its cards are never smaller than reads easily, and a
// little larger than life on a screen with room for it. Smaller than that is
// the writer's to ask for, by zooming out by hand.
const readable = 0.875;
const largest = 1.25;
// The room kept clear around the cards, and at the foot for the tools.
const room = { side: 32, phoneSide: 16, top: 32, foot: 88 };
const zoomRange = { min: 0.25, max: 2 };

/** How long a move of the board takes: no time at all for someone who asked for less motion. */
const pace = (ms: number) => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms);

// React Flow's look, drawn from the design tokens.
const themed =
  "[text-rendering:geometricPrecision] opacity-0 in-data-framed:opacity-100 [--xy-background-color:var(--background)] [--xy-background-pattern-dots-color:var(--border)] [--xy-edge-stroke:var(--muted-foreground)] [--xy-edge-stroke-selected:var(--foreground)] [--xy-edge-stroke-width:1.5] [--xy-connectionline-stroke:var(--foreground)] [--xy-handle-background-color:var(--foreground)] [--xy-handle-border-color:var(--background)] [--xy-selection-background-color:color-mix(in_oklab,var(--foreground)_6%,transparent)] [--xy-selection-border-default:1px_solid_var(--ring)] [--xy-attribution-background-color:transparent]";

// What a screen reader hears on the board, in the words the writer sees.
const ariaLabelConfig = {
  "node.a11yDescription.default":
    "Press Enter or Space to pick up the card, then the arrow keys to move it. Press Escape to put it down.",
  "node.a11yDescription.ariaLiveMessage": ({
    direction,
  }: {
    direction: string;
    x: number;
    y: number;
  }) => `Moved the card ${direction}.`,
  "edge.a11yDescription.default":
    "Press Enter or Space to select the arrow, then Delete to remove it.",
  "handle.ariaLabel": "Arrow handle",
};

function toNode(card: PlacedCard): CardNode {
  return {
    id: card.id,
    type: "card",
    position: { x: card.x, y: card.y },
    data: { item: card.item },
    ariaLabel: cardName(card.item),
    deletable: false,
  };
}

function toEdge(arrow: BoardArrow, name: (cardId: string) => string): Edge {
  return {
    id: arrow.id,
    source: arrow.from,
    target: arrow.to,
    ariaLabel: `Arrow from ${name(arrow.from)} to ${name(arrow.to)}`,
    ariaRole: "button",
    type: "order",
    markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
  };
}

/**
 * Arrange: the piece's whiteboard, and nothing else on the page. It runs to
 * every edge under the bar. Ideas and gathered notes wait behind Add card
 * until the writer puts them on the board, drags them anywhere and draws
 * arrows between them. The order for writing is read only from those arrows:
 * each card carries its number, and the whole of it, with what the arrows
 * leave open, is in a panel the bar opens.
 */
export function Arrange(props: ArrangeProps) {
  return (
    <ReactFlowProvider>
      <ArrangeBoard {...props} />
    </ReactFlowProvider>
  );
}

function ArrangeBoard({ pieceId, items, cards, arrows }: ArrangeProps) {
  const { fitView, screenToFlowPosition, setViewport } = useReactFlow<CardNode>();
  const measured = useNodesInitialized();
  const phone = useIsMobile();
  const [nodes, setNodes] = useState(() => cards.map(toNode));
  const [edges, setEdges] = useState(() => {
    const text = new Map(cards.map((card) => [card.id, card.item.text]));
    return arrows.map((arrow) => toEdge(arrow, (id) => text.get(id) ?? ""));
  });
  const [removing, setRemoving] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string>();
  const beside = usePanel() === essayPanels.order;
  const boardRef = useRef<HTMLElement>(null);

  // The latest cards, for saves that run after the writer stops moving one.
  const nodesRef = useRef(nodes);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);
  const pendingMoves = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; release: () => void }>());
  // Where each card is stored, to put it back there if a move does not save.
  const stored = useRef(new Map(cards.map((card) => [card.id, { x: card.x, y: card.y }])));
  // Arrows being saved, by the two cards they join, so the same arrow is not saved twice.
  const drawing = useRef(new Set<string>());
  const drafts = useRef(0);
  // Arrows removed while still being saved; each is removed once its save is back.
  const droppedDrafts = useRef(new Set<string>());

  const onBoard = new Set(nodes.map((node) => itemKey(node.data.item)));
  const tray = items.filter((item) => !onBoard.has(itemKey(item)));
  // Each card's text, top to bottom, for the order and the arrows.
  const names = new Map(
    [...nodes]
      .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
      .map((node) => [node.id, node.data.item.text]),
  );
  const name = (id: string) => names.get(id) ?? "";
  const boardArrows = edges.map((edge) => ({ id: edge.id, from: edge.source, to: edge.target }));
  // An arrow being removed is gone from the board and the order at once; its
  // row in the list stays until the removal lands, so no row moves under the pointer.
  const shownEdges = removing.size ? edges.filter((edge) => !removing.has(edge.id)) : edges;
  const order = readOrder(
    nodes.map((node) => ({ id: node.id, ...node.position })),
    boardArrows.filter((arrow) => !removing.has(arrow.id)),
  );

  // Saves go one at a time, in the order made, so a card is on the server
  // before it is moved or sent back, and an arrow is gone before it is drawn
  // again. One that does not reach the server stays on the board and is sent
  // again on its own, holding the ones after it.
  const [send] = useState(() => saveInOrder());

  function failed(result: { error?: string }) {
    if (result.error) setError(result.error);
    return Boolean(result.error);
  }

  // The card is on the board at once, with an id made here; if it cannot be
  // saved it goes back to the tray, with any arrow drawn to it, and says so.
  async function place(item: ArrangeItem, at?: { x: number; y: number }) {
    setError(undefined);
    const spot = at ?? nextSpot();
    const cardId = crypto.randomUUID();
    stored.current.set(cardId, spot);
    setNodes((current) => [...current, toNode({ id: cardId, item, ...spot })]);
    if (failed(await send(() => placeCard(pieceId, cardId, { kind: item.kind, id: item.id }, spot.x, spot.y)))) {
      setNodes((current) => current.filter((node) => node.id !== cardId));
      setEdges((current) => current.filter((edge) => edge.source !== cardId && edge.target !== cardId));
    }
  }

  // A placed card lands at the free spot nearest the top middle of what the writer can see.
  function nextSpot() {
    const box = boardRef.current?.getBoundingClientRect();
    const middle = box
      ? screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 3 })
      : { x: 0, y: 0 };
    const origin = { x: Math.round(middle.x - cardOffset.x), y: Math.round(middle.y - cardOffset.y) };
    const taken = nodesRef.current.map((node) => ({
      ...node.position,
      width: node.measured?.width ?? cardRoom.width,
      height: node.measured?.height ?? cardRoom.height,
    }));
    const free = (x: number, y: number) =>
      taken.every(
        (box) =>
          x + cardRoom.width + cardRoom.gap <= box.x ||
          box.x + box.width + cardRoom.gap <= x ||
          y + cardRoom.height + cardRoom.gap <= box.y ||
          box.y + box.height + cardRoom.gap <= y,
      );
    // Ring by ring outward from the middle, on a grid one card apart.
    const [across, down] = [cardRoom.width + cardRoom.gap, cardRoom.height + cardRoom.gap];
    for (let ring = 0; ring <= taken.length; ring++) {
      const cells: [number, number][] = [];
      for (let row = -ring; row <= ring; row++) {
        for (let column = -ring; column <= ring; column++) {
          if (Math.max(Math.abs(row), Math.abs(column)) === ring) cells.push([column, row]);
        }
      }
      cells.sort(([a, b], [c, d]) => a * a + b * b - (c * c + d * d) || b - d || a - c);
      for (const [column, row] of cells) {
        const spot = { x: origin.x + column * across, y: origin.y + row * down };
        if (free(spot.x, spot.y)) return spot;
      }
    }
    return origin;
  }

  function saveMoveSoon(cardId: string) {
    const pending = pendingMoves.current.get(cardId);
    clearTimeout(pending?.timer);
    const release = pending?.release ?? holdLeaving();
    const timer = setTimeout(async () => {
      pendingMoves.current.delete(cardId);
      const node = nodesRef.current.find((card) => card.id === cardId);
      if (node) {
        const spot = { ...node.position };
        if (!failed(await send(() => moveCard(pieceId, cardId, spot.x, spot.y)))) {
          stored.current.set(cardId, spot);
        } else if (!pendingMoves.current.has(cardId)) {
          const back = stored.current.get(cardId);
          if (back) setNodes((current) => current.map((card) => (card.id === cardId ? { ...card, position: back } : card)));
        }
      }
      release();
    }, settle);
    pendingMoves.current.set(cardId, { timer, release });
  }

  const onNodesChange: OnNodesChange<CardNode> = (changes) => {
    setNodes((current) => changes.applyTo(current));
    // A drag reports its end with dragging off; an arrow-key step never sets it.
    for (const change of changes.getByType("position")) {
      if (!change.dragging) saveMoveSoon(change.id);
    }
  };

  const onEdgesChange: OnEdgesChange = (changes) => setEdges((current) => changes.applyTo(current));

  async function draw(from: string, to: string) {
    const pair = `${from}>${to}`;
    // An arrow on its way off the board can be drawn again: its removal reaches the server first.
    if (from === to || drawing.current.has(pair) || shownEdges.some((edge) => edge.source === from && edge.target === to)) {
      return;
    }
    drawing.current.add(pair);
    setError(undefined);
    const draft = `new:${++drafts.current}`;
    setEdges((current) => [...current, toEdge({ id: draft, from, to }, name)]);
    const result = await send(() => drawArrow(pieceId, from, to));
    drawing.current.delete(pair);
    const arrowId = "arrowId" in result ? result.arrowId : undefined;
    if (droppedDrafts.current.delete(draft)) {
      if (arrowId && failed(await send(() => removeArrow(pieceId, arrowId)))) {
        setEdges((current) => [...current, toEdge({ id: arrowId, from, to }, name)]);
      }
      return;
    }
    // An arrow the board still has (its removal was refused) is the same arrow: the draft goes.
    setEdges((current) =>
      arrowId && !current.some((edge) => edge.id === arrowId)
        ? current.map((edge) => (edge.id === draft ? { ...edge, id: arrowId } : edge))
        : current.filter((edge) => edge.id !== draft),
    );
    failed(result);
  }

  async function unsaveArrows(gone: Edge[]) {
    setError(undefined);
    // An arrow still being saved is marked now, so it is removed once its save is back.
    const drafts = gone.filter((edge) => edge.id.startsWith("new:"));
    for (const edge of drafts) droppedDrafts.current.add(edge.id);
    for (const edge of gone) {
      if (drafts.includes(edge)) continue;
      if (failed(await send(() => removeArrow(pieceId, edge.id)))) {
        setEdges((current) => (current.some((kept) => kept.id === edge.id) ? current : [...current, edge]));
      }
    }
  }

  // From the list, an arrow stays in place until its removal is saved, so the rows do not shift under the pointer.
  async function remove(arrow: BoardArrow) {
    if (removing.has(arrow.id)) return;
    if (arrow.id.startsWith("new:")) {
      setEdges((current) => current.filter((edge) => edge.id !== arrow.id));
      droppedDrafts.current.add(arrow.id);
      return;
    }
    setError(undefined);
    setRemoving((current) => new Set(current).add(arrow.id));
    if (!failed(await send(() => removeArrow(pieceId, arrow.id)))) {
      setEdges((current) => current.filter((edge) => edge.id !== arrow.id));
    }
    setRemoving((current) => {
      const next = new Set(current);
      next.delete(arrow.id);
      return next;
    });
  }

  async function backToTray(cardId: string) {
    const card = nodes.find((node) => node.id === cardId);
    if (!card) return;
    setError(undefined);
    const joined = edges.filter((edge) => edge.source === cardId || edge.target === cardId);
    // An arrow still being saved goes with the card, and stays gone if the card comes back.
    const saved = joined.filter((edge) => !edge.id.startsWith("new:"));
    for (const edge of joined) if (!saved.includes(edge)) droppedDrafts.current.add(edge.id);
    setNodes((current) => current.filter((node) => node.id !== cardId));
    setEdges((current) => current.filter((edge) => !joined.includes(edge)));
    if (failed(await send(() => returnToTray(pieceId, cardId)))) {
      setNodes((current) => [...current, card]);
      setEdges((current) => [...current, ...saved.filter((edge) => !current.some((kept) => kept.id === edge.id))]);
    }
  }

  function show(cardIds: string[]) {
    setNodes((current) => current.map((node) => ({ ...node, selected: cardIds.includes(node.id) })));
    void fitView({ ...fitOptions, nodes: cardIds.map((id) => ({ id })), duration: pace(300) });
  }

  // Frames the cards in the room the board has now. They are shown whole, in
  // the middle, when that leaves them readable: as large as fits, up to a
  // little over life size. A board too big for that is shown from the first
  // card in its order, at `otherwise`, and is moved through.
  function frame(otherwise: number, duration = 0) {
    const box = boardRef.current?.getBoundingClientRect();
    const cards = nodes.filter((node) => node.measured?.width);
    if (!box || !cards.length) return;
    const bounds = getNodesBounds(cards);
    const side = box.width < 640 ? room.phoneSide : room.side;
    const [wide, tall] = [box.width - side * 2, box.height - room.top - room.foot];
    const whole = Math.min(wide / bounds.width, tall / bounds.height);
    const zoom = whole >= readable ? Math.min(whole, largest) : otherwise;
    const first = cards.find((node) => node.id === order.items[0]?.cardId)?.position ?? bounds;
    const [width, height] = [bounds.width * zoom, bounds.height * zoom];
    void setViewport(
      {
        zoom,
        x: width <= wide ? (box.width - width) / 2 - bounds.x * zoom : side - first.x * zoom,
        y: height <= tall ? room.top + (tall - height) / 2 - bounds.y * zoom : room.top - first.y * zoom,
      },
      { duration: pace(duration) },
    );
  }

  // As it opens, once the cards have their sizes, and before it is seen: the
  // board is shown only then, so it never jumps into place.
  const framed = useRef(false);
  useLayoutEffect(() => {
    if (framed.current || (nodes.length > 0 && !measured)) return;
    framed.current = true;
    frame(1);
    boardRef.current?.setAttribute("data-framed", "");
  });
  // And again when the order takes its side of the page or gives it back, so no card is left under it.
  const wasBeside = useRef(beside);
  useEffect(() => {
    if (wasBeside.current === beside) return;
    wasBeside.current = beside;
    frame(readable, 250);
  });

  const picked = nodes.filter((node) => node.selected);

  function drop(event: React.DragEvent) {
    const key = event.dataTransfer.getData(trayDragType);
    const item = tray.find((candidate) => itemKey(candidate) === key);
    if (!item) return;
    event.preventDefault();
    const at = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    void place(item, { x: Math.round(at.x - cardOffset.x), y: Math.round(at.y - cardOffset.y) });
  }

  // What each card says of the order: its number, and what the arrows leave open at it.
  const numbers = new Map(
    order.items.map((item) => [item.cardId, item.number]),
  );
  const open = new Map<string, string>();
  for (const problem of order.problems) {
    const at =
      problem.kind === "branch"
        ? problem.after
        : problem.kind === "join"
          ? problem.at
          : problemCards(problem)[0];
    if (at && !open.has(at)) open.set(at, problemText(problem, name));
  }

  return (
    <>
      <section
        ref={boardRef}
        aria-label="Board"
        data-beside={beside || undefined}
        // The board gives the order its side of the page while it is open, so no card is under it.
        className="absolute inset-0 overflow-hidden md:data-beside:end-(--container-details)"
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(trayDragType)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
        }}
        onDrop={drop}
      >
        <BoardContext
          value={{
            pieceId,
            returnToTray: (cardId) => void backToTray(cardId),
            numbers,
            open,
            docked: phone,
          }}
        >
          <ReactFlow<CardNode>
            className={themed}
            nodes={nodes}
            edges={shownEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            // An arrow starts at any side of a card and ends at any side of another.
            connectionMode={ConnectionMode.Loose}
            connectionRadius={32}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={(connection: Connection) => void draw(connection.source, connection.target)}
            onEdgesDelete={(gone) => void unsaveArrows(gone)}
            isValidConnection={(connection) =>
              connection.source !== connection.target &&
              !shownEdges.some((edge) => edge.source === connection.source && edge.target === connection.target)
            }
            deleteKeyCode={["Backspace", "Delete"]}
            defaultMarkerColor={null}
            ariaLabelConfig={ariaLabelConfig}
            minZoom={zoomRange.min}
            maxZoom={zoomRange.max}
            // As on Mural or Figma: two fingers or the wheel move the board, a pinch or the wheel with Ctrl or Cmd zooms it, and a drag on empty board moves it too.
            panOnScroll
            zoomOnPinch
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.5} />
            {/* Clear of a phone's home indicator and its dock; 15px, the board's own margin, on a computer. */}
            <Panel position="bottom-center" className="flex flex-col items-center gap-step-2 pb-[calc(max(0px,var(--safe-bottom)-15px)+var(--foot-room))]">
              {/* On a phone a picked card's actions stand here, where a thumb is and the screen always has room. */}
              {phone && picked.length === 1 && (
                <div
                  role="toolbar"
                  aria-label="This card"
                  className="flex items-center gap-step-1 rounded-xl border bg-popover p-step-1 text-popover-foreground shadow-md"
                >
                  <CardActions id={picked[0].id} item={picked[0].data.item} />
                </div>
              )}
              <Tools
                tray={tray}
                placed={nodes.length}
                onPlace={(item) => void place(item)}
                onFit={() => frame(readable, 200)}
              />
            </Panel>
          </ReactFlow>
        </BoardContext>
        {/* An empty board says what it holds, in its middle, and lets the board under it be moved. */}
        {nodes.length === 0 && (
          <ListEmpty
            centred
            className="pointer-events-none z-10 *:pointer-events-auto"
            action={
              tray.length ? (
                <EmptyAction onClick={() => void place(tray[0])}>Add the first card</EmptyAction>
              ) : (
                <EmptyAction href={`/pieces/${pieceId}`}>Write an idea</EmptyAction>
              )
            }
          >
            {tray.length
              ? "Nothing is on the board yet. Its cards are your ideas and gathered primitives."
              : "The board holds a card for each idea and gathered primitive. This essay has none yet."}
          </ListEmpty>
        )}
      </section>
      <SidePanel name={essayPanels.order} title="Order">
        <ArrangeOrder
          order={order}
          arrows={boardArrows}
          names={names}
          removing={removing}
          onDraw={(from, to) => void draw(from, to)}
          onRemove={(arrow) => void remove(arrow)}
          onShow={show}
        />
      </SidePanel>
      {error && (
        <div
          role="alert"
          className="absolute inset-x-step-4 top-step-4 z-10 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-step-2 rounded-lg border bg-background py-step-1 ps-step-3 pe-step-1 text-ui text-destructive shadow-md"
        >
          {error}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Dismiss"
            onClick={() => setError(undefined)}
          >
            <XIcon />
          </Button>
        </div>
      )}
    </>
  );
}

/**
 * The board's tools, floating at its foot: the cards still waiting, then the
 * zoom, with its level, and a way to see the whole board. Nothing else stands
 * on the board.
 */
function Tools({
  tray,
  placed,
  onPlace,
  onFit,
}: {
  tray: ArrangeItem[];
  placed: number;
  onPlace: (item: ArrangeItem) => void;
  onFit: () => void;
}) {
  const { zoomIn, zoomOut, zoomTo } = useReactFlow<CardNode>();
  const { zoom } = useViewport();
  const percent = Math.round(zoom * 100);
  return (
    <div
      role="toolbar"
      aria-label="Board tools"
      className="flex items-center gap-step-1 rounded-xl border bg-popover p-step-1 text-popover-foreground shadow-md"
    >
      <Popover>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="tap"
              aria-label={`Add card, ${tray.length} waiting`}
            />
          }
        >
          <StickyNoteIcon
            aria-hidden="true"
            strokeWidth={1.5}
            data-icon="inline-start"
          />
          Add card
          {tray.length > 0 && (
            <span className="text-caption text-muted-foreground tabular-nums">
              {tray.length}
            </span>
          )}
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          sideOffset={12}
          className="max-h-[min(24rem,60dvh)] w-72 overflow-y-auto"
        >
          <ArrangeTray items={tray} placed={placed} onPlace={onPlace} />
        </PopoverContent>
      </Popover>
      <Separator orientation="vertical" className="my-step-1" />
      <Button
        type="button"
        variant="ghost"
        size="icon-bar"
        aria-label="Zoom out"
        disabled={zoom <= zoomRange.min}
        className="max-md:hidden"
        onClick={() => void zoomOut({ duration: pace(150) })}
      >
        <MinusIcon aria-hidden="true" strokeWidth={1.5} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="tap"
        aria-label={`Zoom, ${percent}%. Back to 100%`}
        title="Back to 100%"
        onClick={() => void zoomTo(1, { duration: pace(150) })}
      >
        <span className="w-10 text-center text-ui tabular-nums">
          {percent}%
        </span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-bar"
        aria-label="Zoom in"
        disabled={zoom >= zoomRange.max}
        className="max-md:hidden"
        onClick={() => void zoomIn({ duration: pace(150) })}
      >
        <PlusIcon aria-hidden="true" strokeWidth={1.5} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-bar"
        aria-label="Fit the board"
        title="Fit the board"
        onClick={onFit}
      >
        <MaximizeIcon aria-hidden="true" strokeWidth={1.5} />
      </Button>
    </div>
  );
}
