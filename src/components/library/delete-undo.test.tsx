import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Button } from "@/components/ui/button";

const { deleteNotes, dropNoteImages, notesHere, readNotes, restoreNotes } = vi.hoisted(() => ({ deleteNotes: vi.fn(), dropNoteImages: vi.fn(), notesHere: vi.fn(), readNotes: vi.fn(), restoreNotes: vi.fn() }));
vi.mock("@/lib/notes/actions", () => ({ deleteNotes, dropNoteImages, notesHere, readNotes, restoreNotes }));
vi.mock("next/navigation", () => ({ usePathname: vi.fn(), useRouter: vi.fn() }));

const settled = vi.fn();

/** The app as a page load starts it, with nothing remembered but what this browser keeps. */
async function load() {
  vi.resetModules();
  const { BarStatus, showStatus } = await import("@/components/shell/bar-status");
  const { useDeleteUndo } = await import("./delete-undo");
  (await import("@/lib/kept-store")).openScope("u1:w1");
  function List() {
    const [hidden, setHidden] = useState<string[]>([]);
    const remove = useDeleteUndo({
      hide: (ids) => setHidden((now) => [...now, ...ids]),
      show: (ids) => setHidden((now) => now.filter((id) => !ids.includes(id))),
      settled,
    });
    const items = ["a", "b", "c", "d"].filter((id) => !hidden.includes(id));
    return (
      <>
        <ul>{items.map((id) => <li key={id}>{id}</li>)}</ul>
        <Button onClick={() => remove(["a", "b", "c"].map((id) => ({ id, kind: "Idea" })))}>Delete</Button>
      </>
    );
  }
  return { List, BarStatus, showStatus };
}

const rows = () => screen.getAllByRole("listitem").map((row) => row.textContent);
const undo = () => screen.getByRole("button", { name: "Undo" });

// Three notes went for good with nothing in the bar to take them back.
describe("the undo of a delete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/primitives");
    deleteNotes.mockImplementation(async (ids: string[]) => ({ deleted: ids.map((id) => ({ id, note: { snapshot: { id }, images: [] } })) }));
    readNotes.mockImplementation(async (ids: string[]) => ids.map((id) => ({ id, note: { snapshot: { id }, images: [] } })));
    notesHere.mockResolvedValue([]);
    restoreNotes.mockImplementation(async (all: unknown[]) => ({ restored: all.length }));
  });
  afterEach(cleanup);

  it("stays when the list is drawn afresh under it, and puts every note back", async () => {
    const { List, BarStatus } = await load();
    const page = (key: string) => (
      <>
        <BarStatus />
        <List key={key} />
      </>
    );
    const { rerender } = render(page("one"));
    fireEvent.click(screen.getByText("Delete"));
    await act(async () => rerender(page("two")));
    expect(rows()).toEqual(["d"]);
    await act(async () => fireEvent.click(undo()));
    expect(rows()).toEqual(["a", "b", "c", "d"]);
    expect(restoreNotes).toHaveBeenCalledWith([{ id: "c" }, { id: "b" }, { id: "a" }]);
  });

  it("stays when the list itself has gone from the page", async () => {
    const { List, BarStatus } = await load();
    const { rerender } = render(<><BarStatus /><List /></>);
    fireEvent.click(screen.getByText("Delete"));
    await act(async () => rerender(<><BarStatus /></>));
    await act(async () => fireEvent.click(undo()));
    expect(restoreNotes).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalled();
  });

  it("stays when something else is said in the bar, or taken from it", async () => {
    const { List, BarStatus, showStatus } = await load();
    render(<><BarStatus /><List /></>);
    fireEvent.click(screen.getByText("Delete"));
    await act(async () => showStatus({ message: "Link copied" }));
    expect(undo()).toBeTruthy();
    await act(async () => showStatus(null));
    await act(async () => fireEvent.click(undo()));
    expect(rows()).toEqual(["a", "b", "c", "d"]);
  });

  it("is offered again after a reload", async () => {
    const { List: Before } = await load();
    const before = render(<Before />);
    await act(async () => fireEvent.click(screen.getByText("Delete")));
    // A reload runs no clean-up and starts the app's modules afresh.
    const kept = { ...window.sessionStorage };
    window.history.replaceState(null, "", "/elsewhere");
    before.unmount();
    window.history.replaceState(null, "", "/primitives");
    for (const [key, value] of Object.entries(kept)) window.sessionStorage.setItem(key, value as string);
    const { List: After, BarStatus } = await load();
    render(<><BarStatus /><After /></>);
    await waitFor(() => expect(rows()).toEqual(["d"]));
    await act(async () => fireEvent.click(undo()));
    expect(restoreNotes).toHaveBeenCalledWith([{ id: "c" }, { id: "b" }, { id: "a" }]);
  });

  // An undo cut off by a reload hid notes the server had, and said they did not come back.
  it("never hides, after a reload, a note the server has, and finishes an undo the reload cut off", async () => {
    const { List: Before, BarStatus: Bar } = await load();
    const before = render(<><Bar /><Before /></>);
    await act(async () => fireEvent.click(screen.getByText("Delete")));
    // The page goes with the undo still on its way.
    restoreNotes.mockReturnValueOnce(new Promise(() => {}));
    await act(async () => fireEvent.click(undo()));
    const kept = { ...window.sessionStorage };
    before.unmount();
    for (const [key, value] of Object.entries(kept)) window.sessionStorage.setItem(key, value as string);

    // The server had put one back, and the rest come now.
    const there = new Set(["c"]);
    notesHere.mockImplementation(async (ids: string[]) => ids.filter((id) => there.has(id)));
    restoreNotes.mockImplementation(async (all: { id: string }[]) => {
      for (const { id } of all) there.add(id);
      return { restored: all.length };
    });
    const { List: After, BarStatus } = await load();
    render(<><BarStatus /><After /></>);
    await waitFor(() => expect(settled).toHaveBeenCalled());
    expect(restoreNotes).toHaveBeenLastCalledWith([{ id: "b" }, { id: "a" }]);
    expect(rows()).toEqual(["a", "b", "c", "d"]);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(Object.keys(window.sessionStorage).filter((key) => key.startsWith("hone:deleted:"))).toEqual([]);
  });

  // The delete reached the server, its answer did not reach the page, and nothing was kept to bring the notes back.
  it.each([true, false])("loses nothing to a reload before the delete is answered (undo pressed: %s)", async (pressed) => {
    const { List: Before, BarStatus: Bar } = await load();
    const before = render(<><Bar /><Before /></>);
    deleteNotes.mockReturnValueOnce(new Promise(() => {}));
    await act(async () => fireEvent.click(screen.getByText("Delete")));
    if (pressed) await act(async () => fireEvent.click(undo()));
    const kept = { ...window.sessionStorage };
    before.unmount();
    for (const [key, value] of Object.entries(kept)) window.sessionStorage.setItem(key, value as string);

    const { List: After, BarStatus } = await load();
    render(<><BarStatus /><After /></>);
    if (!pressed) {
      await waitFor(() => expect(rows()).toEqual(["d"]));
      await act(async () => fireEvent.click(undo()));
    }
    await waitFor(() => expect(restoreNotes).toHaveBeenCalledWith([{ id: "c" }, { id: "b" }, { id: "a" }]));
    expect(rows()).toEqual(["a", "b", "c", "d"]);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("goes when the writer goes to another page", async () => {
    const { List, BarStatus } = await load();
    const { rerender } = render(<><BarStatus /><List /></>);
    await act(async () => fireEvent.click(screen.getByText("Delete")));
    window.history.replaceState(null, "", "/sources");
    await act(async () => rerender(<><BarStatus /></>));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });
});
