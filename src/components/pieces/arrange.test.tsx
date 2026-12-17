import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ControlProps, EdgeChange, NodeChange, NodeProps, ReactFlowProps } from "@xyflow/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Arrange, type PlacedCard } from "./arrange";
import type { ArrangeItem, CardNode } from "./board-card";

// React Flow measures cards in a real browser, which jsdom is not. Here the board
// renders each card through its node type and keeps the props it was given, so
// the tests can do what a drag, a connection or the Delete key would.
const flow = vi.hoisted(() => ({
  props: null as ReactFlowProps<CardNode> | null,
  controls: null as ControlProps | null,
  fitView: vi.fn(),
}));

vi.mock("@xyflow/react", async () => {
  const actual = await vi.importActual<typeof import("@xyflow/react")>("@xyflow/react");
  return {
    ...actual,
    ReactFlowProvider: ({ children }: { children: React.ReactNode }) => children,
    useReactFlow: () => ({ screenToFlowPosition: (point: { x: number; y: number }) => point, fitView: flow.fitView }),
    Handle: () => null,
    Background: () => null,
    Controls: (props: ControlProps) => {
      flow.controls = props;
      return null;
    },
    ReactFlow: (props: ReactFlowProps<CardNode>) => {
      flow.props = props;
      // Only the props a card reads are given, as React Flow would give them.
      const Card = props.nodeTypes?.card as unknown as ComponentType<Pick<NodeProps<CardNode>, "id" | "data" | "selected">>;
      return (
        <div>
          {props.nodes?.map((node) => (
            <div key={node.id} role="group" aria-label={node.ariaLabel} data-selected={node.selected ? "" : undefined}>
              <Card id={node.id} data={node.data} selected={node.selected ?? false} />
            </div>
          ))}
          {props.edges?.map((edge) => (
            <span key={edge.id} data-edge={edge.id}>
              {edge.ariaLabel}
            </span>
          ))}
          {props.children}
        </div>
      );
    },
  };
});

const actions = vi.hoisted(() => ({
  placeCard: vi.fn(),
  moveCard: vi.fn(),
  returnToTray: vi.fn(),
  drawArrow: vi.fn(),
  removeArrow: vi.fn(),
}));
vi.mock("@/lib/pieces/board-actions", () => actions);

const { EdgeChangeset, NodeChangeset } = await vi.importActual<typeof import("@xyflow/react")>("@xyflow/react");

const pieceId = "p1";
const stall: ArrangeItem = { kind: "idea", id: "i1", text: "Open with the stall" };
const claim: ArrangeItem = { kind: "idea", id: "i2", text: "Name the claim" };
const paper: ArrangeItem = { kind: "note", id: "n1", text: "Paper beats screens", noteKind: "story" };
const placed: PlacedCard[] = [
  { id: "c1", item: stall, x: 0, y: 0 },
  { id: "c2", item: claim, x: 0, y: 200 },
];

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset();
  actions.moveCard.mockResolvedValue({});
  actions.returnToTray.mockResolvedValue({});
  actions.removeArrow.mockResolvedValue({});
  flow.fitView.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderBoard(arrows: { id: string; from: string; to: string }[] = []) {
  render(<Arrange pieceId={pieceId} items={[stall, claim, paper]} cards={placed} arrows={arrows} />);
}

const tray = () => within(screen.getByRole("region", { name: "Tray" }));
const order = () => within(screen.getByRole("region", { name: "Order" }));
const numbered = () =>
  order()
    .queryAllByRole("listitem")
    .filter((item) => item.closest("ol"))
    .map((item) => item.textContent);

function props() {
  if (!flow.props) throw new Error("The board has not rendered.");
  return flow.props;
}

describe("Arrange", () => {
  it("shows placed cards on the board and the rest in the tray", () => {
    renderBoard();
    expect(screen.getByRole("group", { name: "Idea: Open with the stall" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Idea: Name the claim" })).toBeTruthy();
    expect(tray().getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Note · StoryPaper beats screens"]);
  });

  it("tells an idea from a note in words and in shape, not by colour alone", () => {
    render(<Arrange pieceId={pieceId} items={[stall, paper]} cards={[placed[0], { id: "c3", item: paper, x: 300, y: 0 }]} arrows={[]} />);
    const idea = screen.getByRole("group", { name: "Idea: Open with the stall" });
    const note = screen.getByRole("group", { name: "Note, story: Paper beats screens" });
    expect(idea.textContent).toContain("Idea");
    expect(note.textContent).toContain("Note · Story");
    const ideaCard = idea.querySelector("[data-card]")!;
    const noteCard = note.querySelector("[data-card]")!;
    expect(ideaCard.getAttribute("data-card")).toBe("idea");
    expect(noteCard.getAttribute("data-card")).toBe("note");
    // A note has a heavy left edge an idea does not.
    expect(noteCard.className).toMatch(/border-s-4/);
    expect(ideaCard.className).not.toMatch(/border-s-4/);
    // And opens from its card, with a way back to the board.
    expect(within(note).getByRole("link", { name: "Open Paper beats screens" })).toBeTruthy();
  });

  it("places a tray item on the board", async () => {
    actions.placeCard.mockResolvedValue({});
    renderBoard();

    fireEvent.click(tray().getByRole("button", { name: "Place Paper beats screens on the board" }));
    expect(await screen.findByRole("group", { name: "Note, story: Paper beats screens" })).toBeTruthy();
    expect(actions.placeCard).toHaveBeenCalledWith(pieceId, expect.stringMatching(/^[0-9a-f-]{36}$/), { kind: "note", id: "n1" }, expect.any(Number), expect.any(Number));
    expect(tray().getByText("Everything is on the board.")).toBeTruthy();
  });

  it("places a tray item where it is dropped, under the pointer", async () => {
    actions.placeCard.mockResolvedValue({});
    renderBoard();

    const boardRegion = screen.getByRole("region", { name: "Board" });
    const dataTransfer = { types: ["application/x-hone-tray-item"], getData: () => "note:n1", dropEffect: "" };
    fireEvent.dragOver(boardRegion, { dataTransfer });
    expect(dataTransfer.dropEffect).toBe("move");
    // jsdom's drag events carry no pointer position, so the drop is given one.
    const drop = createEvent.drop(boardRegion, { dataTransfer });
    Object.defineProperties(drop, { clientX: { value: 400 }, clientY: { value: 300 } });
    fireEvent(boardRegion, drop);

    expect(await screen.findByRole("group", { name: "Note, story: Paper beats screens" })).toBeTruthy();
    expect(actions.placeCard).toHaveBeenCalledWith(pieceId, expect.any(String), { kind: "note", id: "n1" }, 288, 272);
  });

  it("ignores a drop of something that is not in the tray", () => {
    renderBoard();
    const boardRegion = screen.getByRole("region", { name: "Board" });
    fireEvent.dragOver(boardRegion, { dataTransfer: { types: ["text/plain"], dropEffect: "" } });
    fireEvent.drop(boardRegion, { dataTransfer: { types: ["text/plain"], getData: () => "" } });
    expect(actions.placeCard).not.toHaveBeenCalled();
  });

  it("says so when a card cannot be placed", async () => {
    actions.placeCard.mockResolvedValue({ error: "That didn't save. Try again." });
    renderBoard();
    fireEvent.click(tray().getByRole("button", { name: "Place Paper beats screens on the board" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That didn't save. Try again.");
    // It goes back to the tray.
    expect(tray().getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByRole("group", { name: "Note, story: Paper beats screens" })).toBeNull();
  });

  it("saves a card's spot once it stops moving, not while it is dragged", async () => {
    vi.useFakeTimers();
    renderBoard();

    act(() => {
      props().onNodesChange?.(new NodeChangeset<CardNode>([{ id: "c1", type: "position", position: { x: 40, y: 10 }, dragging: true }]));
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(actions.moveCard).not.toHaveBeenCalled();

    // A drag ends, and an arrow-key step follows: one save, with the last spot.
    const steps: NodeChange<CardNode>[][] = [
      [{ id: "c1", type: "position", position: { x: 300, y: 120 }, dragging: false }],
      [{ id: "c1", type: "position", position: { x: 305, y: 120 } }],
    ];
    for (const step of steps) {
      act(() => {
        props().onNodesChange?.(new NodeChangeset<CardNode>(step));
      });
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(actions.moveCard).toHaveBeenCalledTimes(1);
    expect(actions.moveCard).toHaveBeenCalledWith(pieceId, "c1", 305, 120);
  });

  it("puts a card back where it was, and says so, when its move cannot be saved", async () => {
    vi.useFakeTimers();
    actions.moveCard.mockResolvedValueOnce({ error: "That didn't save. Try again." });
    renderBoard();
    act(() => {
      props().onNodesChange?.(new NodeChangeset<CardNode>([{ id: "c2", type: "position", position: { x: 300, y: 120 } }]));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(screen.getByRole("alert").textContent).toContain("That didn't save. Try again.");
    expect(props().nodes?.find((node) => node.id === "c2")?.position).toEqual({ x: 0, y: 200 });
  });

  it("places each new card at a free spot, so ten placed in a row do not overlap", async () => {
    const ideas: ArrangeItem[] = Array.from({ length: 10 }, (_, i) => ({ kind: "idea", id: `i${i}`, text: `Idea ${i}` }));
    actions.placeCard.mockResolvedValue({});
    render(<Arrange pieceId={pieceId} items={ideas} cards={[]} arrows={[]} />);

    for (const idea of ideas) {
      fireEvent.click(tray().getByRole("button", { name: `Place ${idea.text} on the board` }));
      await screen.findByRole("group", { name: `Idea: ${idea.text}` });
    }
    // A card is 14rem wide, and about seven lines tall at most.
    const boxes = (props().nodes ?? []).map((node) => ({ ...node.position, width: 224, height: 112 }));
    expect(boxes).toHaveLength(10);
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
    }
  });

  it("takes an arrow off the board at once, and keeps its row in the list until its removal is saved", async () => {
    let finish: (value: object) => void = () => {};
    actions.removeArrow.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    renderBoard([
      { id: "a1", from: "c1", to: "c2" },
      { id: "a2", from: "c2", to: "c1" },
    ]);
    const button = () => order().getByRole("button", { name: "Remove arrow from Open with the stall to Name the claim" });
    fireEvent.click(button());
    expect(props().edges?.map((edge) => edge.id)).toEqual(["a2"]);
    expect(button().hasAttribute("disabled")).toBe(false);
    // A second click while it goes does nothing more.
    fireEvent.click(button());
    await waitFor(() => expect(actions.removeArrow).toHaveBeenCalledTimes(1));
    expect(order().getAllByRole("button", { name: /^Remove arrow/ })).toHaveLength(2);

    await act(async () => finish({}));
    await waitFor(() => expect(order().getAllByRole("button", { name: /^Remove arrow/ })).toHaveLength(1));
    expect(order().getByRole("button", { name: "Remove arrow from Name the claim to Open with the stall" })).toBeTruthy();
  });

  it("draws an arrow again while its removal is on its way, sends it once the removal has landed, and keeps the new one", async () => {
    let finish: (value: object) => void = () => {};
    actions.removeArrow.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    actions.drawArrow.mockResolvedValue({ arrowId: "a3" });
    renderBoard([{ id: "a1", from: "c1", to: "c2" }]);
    fireEvent.click(order().getByRole("button", { name: "Remove arrow from Open with the stall to Name the claim" }));
    const again = { source: "c1", target: "c2", sourceHandle: null, targetHandle: null };
    expect(props().isValidConnection?.(again)).toBe(true);
    act(() => {
      props().onConnect?.(again);
    });
    await waitFor(() => expect(actions.removeArrow).toHaveBeenCalledWith(pieceId, "a1"));
    expect(actions.drawArrow).not.toHaveBeenCalled();

    await act(async () => finish({}));
    await waitFor(() => expect(actions.drawArrow).toHaveBeenCalledWith(pieceId, "c1", "c2"));
    await waitFor(() => expect(props().edges?.map((edge) => edge.id)).toEqual(["a3"]));
  });

  it("shows an error apart from the order, where it stays in view, until it is dismissed", async () => {
    actions.placeCard.mockResolvedValue({ error: "That didn't save. Try again." });
    renderBoard();
    fireEvent.click(tray().getByRole("button", { name: "Place Paper beats screens on the board" }));
    const alert = await screen.findByRole("alert");
    expect(screen.getByRole("region", { name: "Order" }).contains(alert)).toBe(false);
    expect(alert.className).toContain("fixed");
    fireEvent.click(within(alert).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("fits the board on load with the same space around the cards as the fit button", () => {
    renderBoard();
    expect(props().fitView).toBe(true);
    expect(props().fitViewOptions).toEqual(flow.controls?.fitViewOptions);
    expect(props().fitViewOptions?.padding).toMatch(/^\d+(px|%)$/);
  });

  it("draws an arrow between two cards and reads the order from it", async () => {
    actions.drawArrow.mockResolvedValue({ arrowId: "a1" });
    renderBoard();
    expect(props().isValidConnection?.({ source: "c1", target: "c1", sourceHandle: null, targetHandle: null })).toBe(false);

    act(() => {
      props().onConnect?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null });
    });
    await waitFor(() => expect(numbered()).toEqual(["1Open with the stall", "2Name the claim"]));
    expect(actions.drawArrow).toHaveBeenCalledWith(pieceId, "c1", "c2");
    await waitFor(() => expect(document.querySelector('[data-edge="a1"]')?.textContent).toBe(
      "Arrow from Open with the stall to Name the claim",
    ));
    // The same arrow is not drawn twice.
    expect(props().isValidConnection?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null })).toBe(false);
  });

  it("takes back an arrow that could not be saved", async () => {
    actions.drawArrow.mockResolvedValue({ error: "That didn't save. Try again." });
    renderBoard();
    act(() => {
      props().onConnect?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null });
    });
    expect((await screen.findByRole("alert")).textContent).toBe("That didn't save. Try again.");
    expect(numbered()).toEqual([]);
  });

  it("removes an arrow from the list, and puts it back if that fails", async () => {
    renderBoard([{ id: "a1", from: "c1", to: "c2" }]);
    expect(numbered()).toEqual(["1Open with the stall", "2Name the claim"]);

    actions.removeArrow.mockResolvedValueOnce({ error: "That didn't save. Try again." });
    fireEvent.click(order().getByRole("button", { name: "Remove arrow from Open with the stall to Name the claim" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    await waitFor(() => expect(numbered()).toEqual(["1Open with the stall", "2Name the claim"]));

    fireEvent.click(order().getByRole("button", { name: "Remove arrow from Open with the stall to Name the claim" }));
    await waitFor(() => expect(numbered()).toEqual([]));
    expect(actions.removeArrow).toHaveBeenLastCalledWith(pieceId, "a1");
  });

  it("keeps one arrow when it is drawn again after its removal was refused", async () => {
    actions.removeArrow.mockResolvedValueOnce({ error: "That didn't save. Try again." });
    actions.drawArrow.mockResolvedValue({ arrowId: "a1" });
    renderBoard([{ id: "a1", from: "c1", to: "c2" }]);
    fireEvent.click(order().getByRole("button", { name: "Remove arrow from Open with the stall to Name the claim" }));
    act(() => {
      props().onConnect?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null });
    });
    await waitFor(() => expect(actions.drawArrow).toHaveBeenCalled());
    await waitFor(() => expect(props().edges?.map((edge) => edge.id)).toEqual(["a1"]));
  });

  it("removes an arrow deleted on the board, even one still being saved", async () => {
    let finish: (value: { arrowId: string }) => void = () => {};
    actions.drawArrow.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderBoard([{ id: "a0", from: "c2", to: "c1" }]);

    act(() => {
      props().onConnect?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null });
    });
    const edges = props().edges ?? [];
    act(() => {
      props().onEdgesChange?.(new EdgeChangeset(edges.map((edge): EdgeChange => ({ id: edge.id, type: "remove" }))));
      props().onEdgesDelete?.(edges);
    });
    // In the order made: the new arrow lands, then both go.
    await act(async () => finish({ arrowId: "a1" }));
    await waitFor(() => expect(actions.removeArrow).toHaveBeenCalledWith(pieceId, "a0"));
    await waitFor(() => expect(actions.removeArrow).toHaveBeenCalledWith(pieceId, "a1"));
    expect(props().edges).toEqual([]);
  });

  it("draws an arrow again after one deleted while saving could not be saved", async () => {
    actions.drawArrow.mockResolvedValueOnce({ error: "That didn't save. Try again." });
    renderBoard();
    act(() => {
      props().onConnect?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null });
    });
    const drafts = props().edges ?? [];
    act(() => {
      props().onEdgesChange?.(new EdgeChangeset(drafts.map((edge): EdgeChange => ({ id: edge.id, type: "remove" }))));
      props().onEdgesDelete?.(drafts);
    });
    // Neither the board nor the database has it, so there is nothing to say.
    await act(async () => {});
    expect(screen.queryByRole("alert")).toBeNull();

    actions.drawArrow.mockResolvedValueOnce({ arrowId: "a2" });
    act(() => {
      props().onConnect?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null });
    });
    await waitFor(() => expect(props().edges?.map((edge) => edge.id)).toEqual(["a2"]));
    expect(actions.removeArrow).not.toHaveBeenCalled();
  });

  it("draws one arrow when the same two cards are joined twice at once", async () => {
    let finish: (value: { arrowId: string }) => void = () => {};
    actions.drawArrow.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    renderBoard();
    act(() => {
      props().onConnect?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null });
      props().onConnect?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null });
    });
    await act(async () => finish({ arrowId: "a1" }));
    await waitFor(() => expect(props().edges?.map((edge) => edge.id)).toEqual(["a1"]));
    expect(actions.drawArrow).toHaveBeenCalledTimes(1);
  });

  it("removes a saving arrow with its card, and keeps it off the board if the card comes back", async () => {
    let finish: (value: { arrowId: string }) => void = () => {};
    actions.drawArrow.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    let refuse: (value: { error: string }) => void = () => {};
    actions.returnToTray.mockReturnValueOnce(new Promise((resolve) => (refuse = resolve)));
    renderBoard();
    act(() => {
      props().onConnect?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null });
    });
    fireEvent.click(
      within(screen.getByRole("group", { name: "Idea: Name the claim" })).getByRole("button", {
        name: "Put Name the claim back in the tray",
      }),
    );
    await act(async () => finish({ arrowId: "a1" }));
    await waitFor(() => expect(actions.returnToTray).toHaveBeenCalled());
    await act(async () => refuse({ error: "That didn't save. Try again." }));
    await waitFor(() => expect(actions.removeArrow).toHaveBeenCalledWith(pieceId, "a1"));
    expect(screen.getByRole("group", { name: "Idea: Name the claim" })).toBeTruthy();
    expect(props().edges).toEqual([]);
  });

  it("puts back an arrow whose removal after saving failed", async () => {
    let finish: (value: { arrowId: string }) => void = () => {};
    actions.drawArrow.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    actions.removeArrow.mockResolvedValueOnce({ error: "That didn't save. Try again." });
    renderBoard();
    act(() => {
      props().onConnect?.({ source: "c1", target: "c2", sourceHandle: null, targetHandle: null });
    });
    const drafts = props().edges ?? [];
    act(() => {
      props().onEdgesChange?.(new EdgeChangeset(drafts.map((edge): EdgeChange => ({ id: edge.id, type: "remove" }))));
      props().onEdgesDelete?.(drafts);
    });
    await act(async () => finish({ arrowId: "a1" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    await waitFor(() => expect(props().edges?.map((edge) => edge.id)).toEqual(["a1"]));
  });

  it("puts a card on the board at once, and keeps it out of the tray while it is saved", async () => {
    let finish: (value: object) => void = () => {};
    actions.placeCard.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    renderBoard();
    fireEvent.click(tray().getByRole("button", { name: "Place Paper beats screens on the board" }));
    expect(screen.getByRole("group", { name: "Note, story: Paper beats screens" })).toBeTruthy();
    expect(tray().getByText("Everything is on the board.")).toBeTruthy();

    // The same item dropped again is no longer in the tray to place.
    const boardRegion = screen.getByRole("region", { name: "Board" });
    fireEvent.drop(boardRegion, { dataTransfer: { types: ["application/x-hone-tray-item"], getData: () => "note:n1" } });
    await act(async () => finish({}));
    expect(actions.placeCard).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps a card placed or moved while offline where the writer put it, says it is retrying, and saves it once the network is back", async () => {
    vi.useFakeTimers();
    const offline = () => Promise.reject(new TypeError("Failed to fetch"));
    actions.placeCard.mockImplementationOnce(offline).mockResolvedValueOnce({});
    actions.moveCard.mockImplementationOnce(offline).mockResolvedValueOnce({});
    renderBoard();
    const status = () => screen.getByRole("status").textContent;

    fireEvent.click(tray().getByRole("button", { name: "Place Paper beats screens on the board" }));
    act(() => {
      props().onNodesChange?.(new NodeChangeset<CardNode>([{ id: "c2", type: "position", position: { x: 300, y: 120 } }]));
    });
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(status()).toBe("Not saved yet. Retrying.");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("group", { name: "Note, story: Paper beats screens" })).toBeTruthy();
    expect(tray().getByText("Everything is on the board.")).toBeTruthy();
    expect(props().nodes?.find((node) => node.id === "c2")?.position).toEqual({ x: 300, y: 120 });

    // The card is placed before the move is sent: one at a time, in the order made.
    expect(actions.moveCard).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(actions.placeCard).toHaveBeenCalledTimes(2);
    expect(actions.placeCard.mock.calls[1]).toEqual(actions.placeCard.mock.calls[0]);
    expect(actions.moveCard).toHaveBeenCalledTimes(1);
    expect(status()).toBe("Not saved yet. Retrying.");
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(actions.moveCard).toHaveBeenCalledTimes(2);
    expect(actions.moveCard).toHaveBeenLastCalledWith(pieceId, "c2", 300, 120);
    expect(status()).toBe("");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("group", { name: "Note, story: Paper beats screens" })).toBeTruthy();
    expect(props().nodes?.find((node) => node.id === "c2")?.position).toEqual({ x: 300, y: 120 });
  });

  it("asks before leaving while a moved card is not saved yet", async () => {
    vi.useFakeTimers();
    renderBoard();
    act(() => {
      props().onNodesChange?.(new NodeChangeset<CardNode>([{ id: "c1", type: "position", position: { x: 9, y: 9 } }]));
    });
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    const after = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it("puts a card back in the tray with its arrows, and back on the board if that fails", async () => {
    renderBoard([{ id: "a1", from: "c1", to: "c2" }]);
    const card = () => screen.getByRole("group", { name: "Idea: Name the claim" });

    actions.returnToTray.mockResolvedValueOnce({ error: "That didn't save. Try again." });
    fireEvent.click(within(card()).getByRole("button", { name: "Put Name the claim back in the tray" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    await waitFor(() => expect(numbered()).toEqual(["1Open with the stall", "2Name the claim"]));

    fireEvent.click(within(card()).getByRole("button", { name: "Put Name the claim back in the tray" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: "Idea: Name the claim" })).toBeNull());
    expect(actions.returnToTray).toHaveBeenLastCalledWith(pieceId, "c2");
    expect(tray().getByRole("button", { name: "Place Name the claim on the board" })).toBeTruthy();
    expect(numbered()).toEqual([]);
  });

  it("shows on the board the cards a problem names", () => {
    renderBoard([
      { id: "a1", from: "c1", to: "c2" },
      { id: "a2", from: "c2", to: "c1" },
    ]);
    fireEvent.click(order().getByRole("button", { name: "Show" }));
    expect(flow.fitView).toHaveBeenCalledWith(expect.objectContaining({ nodes: [{ id: "c1" }, { id: "c2" }] }));
    expect(screen.getByRole("group", { name: "Idea: Open with the stall" }).hasAttribute("data-selected")).toBe(true);
  });

  it("opens a note from its card, with a way back to the board", () => {
    render(<Arrange pieceId={pieceId} items={[paper]} cards={[{ id: "c3", item: paper, x: 0, y: 0 }]} arrows={[]} />);
    expect(screen.getByRole("link", { name: "Open Paper beats screens" }).getAttribute("href")).toBe(
      "/notes/n1?piece=p1&step=arrange",
    );
  });
});
