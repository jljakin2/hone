import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const addIdeas = vi.fn();
const updateIdea = vi.fn();
const removeIdea = vi.fn();
const reorderIdeas = vi.fn();
vi.mock("@/lib/pieces/actions", () => ({
  addIdeas: (...args: unknown[]) => addIdeas(...args),
  updateIdea: (...args: unknown[]) => updateIdea(...args),
  removeIdea: (...args: unknown[]) => removeIdea(...args),
  reorderIdeas: (...args: unknown[]) => reorderIdeas(...args),
}));

const { IdeasList } = await import("./ideas-list");

const ideas = [
  { id: "i1", body: "Drafts stall" },
  { id: "i2", body: "A claim is a bet" },
];

beforeEach(() => {
  addIdeas.mockReset().mockImplementation(async (_piece: string, bodies: string[]) => ({
    ideas: bodies.map((body, n) => ({ id: `saved-${body}-${n}`, body })),
  }));
  updateIdea.mockReset().mockResolvedValue({});
  removeIdea.mockReset().mockResolvedValue({});
  reorderIdeas.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

const idea = (n: number) => screen.getByRole("textbox", { name: `Idea ${n}` }) as HTMLInputElement;
const newIdea = () => screen.getByRole("textbox", { name: "New idea" }) as HTMLInputElement;
const values = () => screen.queryAllByRole("textbox", { name: /^Idea \d+$/ }).map((input) => (input as HTMLInputElement).value);

describe("IdeasList", () => {
  it("adds an idea on Enter and keeps the cursor in the blank row", async () => {
    render(<IdeasList pieceId="p1" ideas={ideas} />);
    fireEvent.change(newIdea(), { target: { value: " Paper first " } });
    fireEvent.keyDown(newIdea(), { key: "Enter" });

    expect(newIdea().value).toBe("");
    expect(values()).toEqual(["Drafts stall", "A claim is a bet", "Paper first"]);
    // Until it is saved, the new idea cannot be changed.
    expect(idea(3).readOnly).toBe(true);
    await waitFor(() => expect(idea(3).readOnly).toBe(false));
    expect(addIdeas).toHaveBeenCalledWith("p1", ["Paper first"]);
  });

  it("keeps ideas that did not save in the list, and tries them again on Enter", async () => {
    addIdeas.mockResolvedValueOnce({ error: "That didn't save. Try again." });
    render(<IdeasList pieceId="p1" ideas={[]} />);
    expect(newIdea().placeholder).toBe("A loose idea, one line");
    fireEvent.keyDown(newIdea(), { key: "Enter" });
    expect(addIdeas).not.toHaveBeenCalled();

    fireEvent.change(newIdea(), { target: { value: "Paper first" } });
    fireEvent.keyDown(newIdea(), { key: "Enter" });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(values()).toEqual(["Paper first"]);
    expect(idea(1).readOnly).toBe(true);
    // Leaving the page asks first while an idea is not saved.
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);

    fireEvent.keyDown(newIdea(), { key: "Enter" });
    await waitFor(() => expect(idea(1).readOnly).toBe(false));
    expect(addIdeas).toHaveBeenLastCalledWith("p1", ["Paper first"]);
    expect(screen.queryByRole("alert")).toBeNull();
    const after = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it("sends the ideas added while others are saving together, in order", async () => {
    let finish = () => {};
    addIdeas.mockImplementationOnce(
      (_piece: string, bodies: string[]) =>
        new Promise(
          (done) =>
            (finish = () =>
              done({
                ideas: bodies.map((body) => ({ id: `first-${body}`, body })),
              })),
        ),
    );
    render(<IdeasList pieceId="p1" ideas={[]} />);
    for (const body of ["One", "Two", "Three"]) {
      fireEvent.change(newIdea(), { target: { value: body } });
      fireEvent.keyDown(newIdea(), { key: "Enter" });
    }
    expect(addIdeas).toHaveBeenCalledTimes(1);
    expect(addIdeas).toHaveBeenLastCalledWith("p1", ["One"]);
    expect(values()).toEqual(["One", "Two", "Three"]);

    await act(async () => finish());
    await waitFor(() => expect(addIdeas).toHaveBeenCalledTimes(2));
    expect(addIdeas).toHaveBeenLastCalledWith("p1", ["Two", "Three"]);
    await waitFor(() => expect(idea(3).readOnly).toBe(false));
    expect(values()).toEqual(["One", "Two", "Three"]);
  });

  it("saves an edited idea when the writer moves on, and removes one left empty", async () => {
    render(<IdeasList pieceId="p1" ideas={ideas} />);
    fireEvent.change(idea(1), { target: { value: "Drafts stall early" } });
    fireEvent.keyDown(idea(1), { key: "Enter" });
    expect(document.activeElement).toBe(idea(2));
    fireEvent.blur(idea(1));
    expect(updateIdea).toHaveBeenCalledWith("p1", "i1", "Drafts stall early");

    // Unchanged, nothing is saved.
    fireEvent.blur(idea(2));
    expect(updateIdea).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(idea(2), { key: "Enter" });
    expect(document.activeElement).toBe(newIdea());

    fireEvent.change(idea(2), { target: { value: " " } });
    fireEvent.blur(idea(2));
    expect(removeIdea).toHaveBeenCalledWith("p1", "i2");
    expect(values()).toEqual(["Drafts stall early"]);
  });

  it("moves ideas with the buttons or Alt and an arrow, and removes one", async () => {
    render(<IdeasList pieceId="p1" ideas={[...ideas, { id: "i3", body: "Paper first" }]} />);
    expect(
      (
        screen.getByRole("button", {
          name: "Move idea 1 up",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole("button", {
          name: "Move idea 3 down",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Move idea 3 up" }));
    expect(values()).toEqual(["Drafts stall", "Paper first", "A claim is a bet"]);
    expect(reorderIdeas).toHaveBeenLastCalledWith("p1", ["i1", "i3", "i2"]);

    fireEvent.keyDown(idea(1), { key: "ArrowDown", altKey: true });
    expect(values()).toEqual(["Paper first", "Drafts stall", "A claim is a bet"]);
    fireEvent.keyDown(idea(1), { key: "ArrowUp", altKey: true });
    expect(reorderIdeas).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Move idea 2 down" }));
    expect(values()).toEqual(["Paper first", "A claim is a bet", "Drafts stall"]);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove idea 1" })));
    expect(removeIdea).toHaveBeenCalledWith("p1", "i3");
    expect(values()).toEqual(["A claim is a bet", "Drafts stall"]);
    expect(document.activeElement).toBe(newIdea());
  });

  it("says when a change does not save", async () => {
    updateIdea.mockResolvedValue({ error: "That didn't save. Try again." });
    render(<IdeasList pieceId="p1" ideas={ideas} />);
    fireEvent.change(idea(1), { target: { value: "Changed" } });
    fireEvent.blur(idea(1));
    expect((await screen.findByRole("alert")).textContent).toBe("That didn't save. Try again.");
  });

  it("puts an idea back when removing or moving it fails, even when the request breaks", async () => {
    removeIdea.mockRejectedValue(new Error("offline"));
    reorderIdeas.mockResolvedValue({ error: "That didn't save. Try again." });
    render(<IdeasList pieceId="p1" ideas={ideas} />);

    fireEvent.click(screen.getByRole("button", { name: "Remove idea 1" }));
    expect(values()).toEqual(["A claim is a bet"]);
    await waitFor(() => expect(values()).toEqual(["Drafts stall", "A claim is a bet"]));
    expect(screen.getByRole("alert").textContent).toBe("That didn't save. Try again.");

    fireEvent.click(screen.getByRole("button", { name: "Move idea 2 up" }));
    await waitFor(() => expect(values()).toEqual(["Drafts stall", "A claim is a bet"]));
  });
});
