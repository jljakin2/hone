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
  addIdeas.mockReset().mockResolvedValue({});
  updateIdea.mockReset().mockResolvedValue({});
  removeIdea.mockReset().mockResolvedValue({});
  reorderIdeas.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

const idea = (n: number) => screen.getByRole("textbox", { name: `Idea ${n}` }) as HTMLInputElement;
const newIdea = () => screen.getByRole("textbox", { name: "New idea" }) as HTMLInputElement;
const values = () => screen.queryAllByRole("textbox", { name: /^Idea \d+$/ }).map((input) => (input as HTMLInputElement).value);

describe("IdeasList", () => {
  it("adds an idea on Enter as a real row at once, with its own id, and keeps the cursor in the blank row", async () => {
    render(<IdeasList pieceId="p1" ideas={ideas} undoFor={0} />);
    fireEvent.change(newIdea(), { target: { value: " Paper first " } });
    fireEvent.keyDown(newIdea(), { key: "Enter" });

    expect(newIdea().value).toBe("");
    expect(values()).toEqual(["Drafts stall", "A claim is a bet", "Paper first"]);
    // Nothing waits on the server: the idea can be changed, moved and removed at once.
    expect(idea(3).readOnly).toBe(false);
    expect((screen.getByRole("button", { name: "Remove idea 3" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Move idea 3 up" }) as HTMLButtonElement).disabled).toBe(false);
    await waitFor(() => expect(addIdeas).toHaveBeenCalledTimes(1));
    const [piece, [sent]] = addIdeas.mock.calls[0];
    expect(piece).toBe("p1");
    expect(sent).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), body: "Paper first" });

    // An edit made before the idea landed goes after it, under the same id.
    fireEvent.change(idea(3), { target: { value: "Paper first, then screen" } });
    fireEvent.blur(idea(3));
    await waitFor(() => expect(updateIdea).toHaveBeenCalledWith("p1", sent.id, "Paper first, then screen"));
  });

  it("does nothing on Enter in an empty blank row", () => {
    render(<IdeasList pieceId="p1" ideas={[]} undoFor={0} />);
    expect(newIdea().placeholder).toBe("A loose idea, one line");
    fireEvent.keyDown(newIdea(), { key: "Enter" });
    expect(addIdeas).not.toHaveBeenCalled();
    expect(values()).toEqual([]);
  });

  it("asks before leaving while an idea is refused, and sends it again unchanged on Enter", async () => {
    addIdeas.mockResolvedValueOnce({ error: "That didn't save. Try again." });
    render(<IdeasList pieceId="p1" ideas={[]} undoFor={0} />);
    fireEvent.change(newIdea(), { target: { value: "Paper first" } });
    fireEvent.keyDown(newIdea(), { key: "Enter" });
    await waitFor(() => expect(idea(1).getAttribute("aria-invalid")).toBe("true"));
    await waitFor(() => {
      const leaving = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(leaving);
      expect(leaving.defaultPrevented).toBe(true);
    });

    idea(1).focus();
    fireEvent.keyDown(idea(1), { key: "Enter" });
    await waitFor(() => expect(addIdeas).toHaveBeenCalledTimes(2));
    expect(addIdeas.mock.calls[1][1]).toEqual(addIdeas.mock.calls[0][1]);
    await waitFor(() => expect(idea(1).getAttribute("aria-invalid")).toBeNull());
    await waitFor(() => {
      const after = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(after);
      expect(after.defaultPrevented).toBe(false);
    });
  });

  it("tries an idea that did not save again on its own, says so meanwhile, and asks before the page is left", async () => {
    vi.useFakeTimers();
    try {
      addIdeas.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce({});
      render(<IdeasList pieceId="p1" ideas={[]} undoFor={0} />);
      fireEvent.change(newIdea(), { target: { value: "Paper first" } });
      fireEvent.keyDown(newIdea(), { key: "Enter" });
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByRole("status").textContent).toBe("Not saved yet. Retrying.");
      expect(values()).toEqual(["Paper first"]);
      const leaving = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(leaving);
      expect(leaving.defaultPrevented).toBe(true);

      await act(async () => vi.advanceTimersByTimeAsync(2000));
      expect(addIdeas).toHaveBeenCalledTimes(2);
      expect(addIdeas.mock.calls[1][1]).toEqual(addIdeas.mock.calls[0][1]);
      expect(screen.getByRole("status").textContent).toBe("");
      const after = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(after);
      expect(after.defaultPrevented).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps an idea the server refuses, and says why under it", async () => {
    addIdeas.mockResolvedValueOnce({ error: "Keep an idea under 500 characters." });
    render(<IdeasList pieceId="p1" ideas={[]} undoFor={0} />);
    fireEvent.change(newIdea(), { target: { value: "Paper first" } });
    fireEvent.keyDown(newIdea(), { key: "Enter" });
    await waitFor(() => expect(idea(1).getAttribute("aria-invalid")).toBe("true"));
    expect(values()).toEqual(["Paper first"]);
    const why = document.getElementById(idea(1).getAttribute("aria-describedby")!);
    expect(why?.textContent).toBe("Keep an idea under 500 characters.");
  });

  it("sends the ideas added while another change is on its way together, in order", async () => {
    let finish = () => {};
    addIdeas.mockImplementationOnce(() => new Promise((done) => (finish = () => done({}))));
    render(<IdeasList pieceId="p1" ideas={[]} undoFor={0} />);
    for (const body of ["One", "Two", "Three"]) {
      fireEvent.change(newIdea(), { target: { value: body } });
      fireEvent.keyDown(newIdea(), { key: "Enter" });
      await act(async () => {});
    }
    expect(addIdeas).toHaveBeenCalledTimes(1);
    expect(addIdeas.mock.calls[0][1].map((one: { body: string }) => one.body)).toEqual(["One"]);
    expect(values()).toEqual(["One", "Two", "Three"]);

    await act(async () => finish());
    await waitFor(() => expect(addIdeas).toHaveBeenCalledTimes(2));
    expect(addIdeas.mock.calls[1][1].map((one: { body: string }) => one.body)).toEqual(["Two", "Three"]);
  });

  it("saves an edited idea when the writer moves on, and removes one left empty", async () => {
    render(<IdeasList pieceId="p1" ideas={ideas} undoFor={0} />);
    fireEvent.change(idea(1), { target: { value: "Drafts stall early" } });
    fireEvent.keyDown(idea(1), { key: "Enter" });
    expect(document.activeElement).toBe(idea(2));
    fireEvent.blur(idea(1));
    await waitFor(() => expect(updateIdea).toHaveBeenCalledWith("p1", "i1", "Drafts stall early"));

    // Unchanged, nothing is saved.
    fireEvent.blur(idea(2));
    await waitFor(() => expect(updateIdea).toHaveBeenCalledTimes(1));

    fireEvent.keyDown(idea(2), { key: "Enter" });
    expect(document.activeElement).toBe(newIdea());

    fireEvent.change(idea(2), { target: { value: " " } });
    fireEvent.blur(idea(2));
    await waitFor(() => expect(removeIdea).toHaveBeenCalledWith("p1", "i2"));
    expect(values()).toEqual(["Drafts stall early"]);
  });

  it("moves ideas with the buttons or Alt and an arrow, and removes one", async () => {
    render(<IdeasList pieceId="p1" ideas={[...ideas, { id: "i3", body: "Paper first" }]} undoFor={0} />);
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
    await waitFor(() => expect(reorderIdeas).toHaveBeenLastCalledWith("p1", ["i1", "i3", "i2"]));

    fireEvent.keyDown(idea(1), { key: "ArrowDown", altKey: true });
    expect(values()).toEqual(["Paper first", "Drafts stall", "A claim is a bet"]);
    fireEvent.keyDown(idea(1), { key: "ArrowUp", altKey: true });
    await waitFor(() => expect(reorderIdeas).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole("button", { name: "Move idea 2 down" }));
    expect(values()).toEqual(["Paper first", "A claim is a bet", "Drafts stall"]);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove idea 1" })));
    await waitFor(() => expect(removeIdea).toHaveBeenCalledWith("p1", "i3"));
    expect(values()).toEqual(["A claim is a bet", "Drafts stall"]);
    expect(document.activeElement).toBe(newIdea());
  });

  it("says why under an edit the server refuses", async () => {
    updateIdea.mockResolvedValue({ error: "Keep an idea under 500 characters." });
    render(<IdeasList pieceId="p1" ideas={ideas} undoFor={0} />);
    fireEvent.change(idea(1), { target: { value: "Changed" } });
    fireEvent.blur(idea(1));
    await waitFor(() => expect(idea(1).getAttribute("aria-invalid")).toBe("true"));
    expect(document.getElementById(idea(1).getAttribute("aria-describedby")!)?.textContent).toBe(
      "Keep an idea under 500 characters.",
    );
  });

  it("puts an idea back when the server refuses to remove or move it", async () => {
    removeIdea.mockResolvedValue({ error: "That idea is gone." });
    reorderIdeas.mockResolvedValue({ error: "Those ideas changed." });
    render(<IdeasList pieceId="p1" ideas={ideas} undoFor={0} />);

    fireEvent.click(screen.getByRole("button", { name: "Remove idea 1" }));
    expect(values()).toEqual(["A claim is a bet"]);
    await waitFor(() => expect(values()).toEqual(["Drafts stall", "A claim is a bet"]));
    expect(screen.getByRole("alert").textContent).toBe("That idea is gone.");

    fireEvent.click(screen.getByRole("button", { name: "Move idea 2 up" }));
    await waitFor(() => expect(values()).toEqual(["Drafts stall", "A claim is a bet"]));
  });

  it("sends the order the server can take, with ideas added meanwhile and none it refused", async () => {
    let finish = () => {};
    addIdeas.mockImplementationOnce(() => new Promise((done) => (finish = () => done({}))));
    render(<IdeasList pieceId="p1" ideas={ideas} undoFor={0} />);
    const enter = async (body: string) => {
      fireEvent.change(newIdea(), { target: { value: body } });
      fireEvent.keyDown(newIdea(), { key: "Enter" });
      await act(async () => {});
    };
    await enter("Slow one");
    await enter("A");
    fireEvent.click(screen.getByRole("button", { name: "Move idea 4 up" }));
    await enter("B");
    await act(async () => finish());
    await waitFor(() => expect(reorderIdeas).toHaveBeenCalledTimes(1));
    const [slow, a, b] = addIdeas.mock.calls.flatMap((call) => call[1]).map((one: { id: string }) => one.id);
    // A and B went together, before the reorder, so the reorder names them both.
    expect(reorderIdeas.mock.calls[0][1]).toEqual(["i1", "i2", a, slow, b]);
  });

  it("tries ideas refused together one by one, and adds a refused idea again once it is changed", async () => {
    addIdeas.mockImplementation(async (_piece: string, batch: { body: string }[]) =>
      batch.some((one) => one.body.length > 10) ? { error: "Keep an idea under 10 characters." } : {},
    );
    let finish = () => {};
    updateIdea.mockImplementationOnce(() => new Promise((done) => (finish = () => done({}))));
    render(<IdeasList pieceId="p1" ideas={ideas} undoFor={0} />);
    // Something on its way, so the next two go together.
    fireEvent.change(idea(1), { target: { value: "Changed" } });
    fireEvent.blur(idea(1));
    for (const body of ["Short", "Far too long an idea"]) {
      fireEvent.change(newIdea(), { target: { value: body } });
      fireEvent.keyDown(newIdea(), { key: "Enter" });
    }
    await act(async () => {});
    await act(async () => finish());
    await waitFor(() => expect(idea(4).getAttribute("aria-invalid")).toBe("true"));
    expect(idea(3).getAttribute("aria-invalid")).toBeNull();
    expect(addIdeas.mock.calls.map((call) => call[1].map((one: { body: string }) => one.body))).toEqual([
      ["Short", "Far too long an idea"],
      ["Short"],
      ["Far too long an idea"],
    ]);

    fireEvent.change(idea(4), { target: { value: "Shorter" } });
    fireEvent.blur(idea(4));
    await waitFor(() => expect(reorderIdeas).toHaveBeenCalledTimes(1));
    expect(addIdeas.mock.calls.at(-1)![1].map((one: { body: string }) => one.body)).toEqual(["Shorter"]);
    expect(updateIdea).toHaveBeenCalledTimes(1);
    expect(idea(4).getAttribute("aria-invalid")).toBeNull();
  });

  it("undoes only the refused change, keeps what the writer did since, and clears the alert once a change lands", async () => {
    let refuse = () => {};
    removeIdea.mockImplementationOnce(() => new Promise((done) => (refuse = () => done({ error: "That idea is gone." }))));
    let land = () => {};
    addIdeas.mockImplementationOnce(() => new Promise((done) => (land = () => done({}))));
    render(<IdeasList pieceId="p1" ideas={ideas} undoFor={0} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove idea 1" }));
    // The offer to take it back passes, and the removal is on its way.
    await act(async () => new Promise<void>((done) => setTimeout(done)));
    fireEvent.change(newIdea(), { target: { value: "Added meanwhile" } });
    fireEvent.keyDown(newIdea(), { key: "Enter" });
    expect(values()).toEqual(["A claim is a bet", "Added meanwhile"]);

    await act(async () => {});
    await act(async () => refuse());
    await waitFor(() => expect(values()).toEqual(["Drafts stall", "A claim is a bet", "Added meanwhile"]));
    expect(screen.getByRole("alert").textContent).toBe("That idea is gone.");
    await waitFor(() => expect(addIdeas).toHaveBeenCalledTimes(1));
    await act(async () => land());
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("keeps sending changes after one that the server answered with a redirect", async () => {
    const redirected = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/sign-in;307;" });
    addIdeas.mockRejectedValueOnce(redirected).mockResolvedValueOnce({});
    render(<IdeasList pieceId="p1" ideas={[]} undoFor={0} />);
    fireEvent.change(newIdea(), { target: { value: "Paper first" } });
    fireEvent.keyDown(newIdea(), { key: "Enter" });
    await waitFor(() => expect(addIdeas).toHaveBeenCalledTimes(1));
    fireEvent.change(newIdea(), { target: { value: "Rewrite less" } });
    fireEvent.keyDown(newIdea(), { key: "Enter" });
    await waitFor(() => expect(addIdeas).toHaveBeenCalledTimes(2));
  });

  it("sends nothing to remove an idea the server never had", async () => {
    addIdeas.mockResolvedValue({ error: "Keep an idea under 500 characters." });
    render(<IdeasList pieceId="p1" ideas={[]} undoFor={0} />);
    fireEvent.change(newIdea(), { target: { value: "Refused" } });
    fireEvent.keyDown(newIdea(), { key: "Enter" });
    await waitFor(() => expect(idea(1).getAttribute("aria-invalid")).toBe("true"));
    fireEvent.click(screen.getByRole("button", { name: "Remove idea 1" }));
    await act(async () => {});
    expect(values()).toEqual([]);
    expect(removeIdea).not.toHaveBeenCalled();
  });
});
