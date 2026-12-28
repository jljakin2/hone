import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Client } from "@/lib/supabase/signed-in";

// The owner's words were lost here before: words typed just before a tag was
// ticked and the page reloaded. The reloaded page was read before the save
// landed, came without them, and the next key saved that older copy over them.
// The page, the kept store and the server's own save run for real; only the
// database and the tag calls are stood in for.

const id = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const craft = { id: "7c9e6679-7425-40de-944b-e07fc1f90ae7", name: "craft" };

type Row = { title: string; kind: string; source: string | null; source_page: string | null; body: string; scaffold?: string };
let row: Row;
let tagged: Set<string>;
let network: "up" | "down";
/** Holds back the answer to a tag change, as when the page goes before it comes. */
let tagsAnswer: boolean;

const actions = vi.hoisted(() => ({ addTag: vi.fn(), removeTag: vi.fn(), createTag: vi.fn(), findLinkedNotes: vi.fn(async () => ({})) }));
vi.mock("@/lib/notes/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }) }));

/** The one row of the notes table, as much of Supabase as a save asks for. */
const database = {
  from: () => {
    let change: Partial<Row> | undefined;
    const answer = () => {
      if (change) row = { ...row, ...change };
      return { data: { ...row }, error: null };
    };
    const query = {
      select: () => query,
      eq: () => query,
      update: (next: Partial<Row>) => {
        change = next;
        return query;
      },
      maybeSingle: async () => answer(),
      then: (done: (value: unknown) => unknown) => {
        const { data } = answer();
        return Promise.resolve({ data: [data], error: null }).then(done);
      },
    };
    return query;
  },
} as unknown as Client;

/** A page as the browser loads it: nothing in memory, only what the device kept. `read` is the note as the server read it for this page. */
async function load(read: { row: Row; tagged: Set<string> }, { layoutFirst = true, writer = "u1:w1" } = {}) {
  cleanup();
  vi.resetModules();
  const { openScope } = await import("@/lib/kept-store");
  const { sendKeptNotes } = await import("./note-store");
  const { NoteEditor } = await import("./note-editor");
  openScope(writer);
  // The app around the page is there first, and sends what was kept while the note is still on its way.
  if (layoutFirst) {
    sendKeptNotes();
    await settle();
  }
  const { title, body } = read.row;
  render(
    <NoteEditor
      note={{
        id,
        title,
        kind: "idea",
        source: "",
        body,
        createdAt: "2026-12-16T09:00:00Z",
        sourcePath: read.row.scaffold === undefined ? null : "Ideas/Paper.md",
        ...(read.row.scaffold === undefined ? {} : { scaffold: read.row.scaffold }),
        tags: read.tagged.has(craft.id) ? [craft] : [],
      }}
      tags={[{ ...craft, count: 1 }]}
    />,
  );
  await settle();
}

const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
const readNow = () => ({ row: { ...row }, tagged: new Set(tagged) });
const field = () => screen.getByLabelText<HTMLTextAreaElement>("Body");
const type = (more: string) => fireEvent.change(field(), { target: { value: field().value + more } });
async function tick() {
  fireEvent.click(screen.getByRole("button", { name: /Add (a )?tag/ }));
  await settle();
  fireEvent.click(screen.getByRole("option", { name: /craft/ }));
}
const hasTag = () => screen.queryByRole("link", { name: "craft" }) !== null;

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  row = { title: "Paper first", kind: "idea", source: null, source_page: null, body: "Start." };
  tagged = new Set();
  network = "up";
  tagsAnswer = true;
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  const { saveNoteFields } = await vi.importActual<typeof import("@/lib/notes/note-save")>("@/lib/notes/note-save");
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (network === "down") throw new TypeError("Failed to fetch");
    const sent = JSON.parse(init.body as string);
    return Response.json(await saveNoteFields(database, sent.id, sent.fields));
  });
  const change = (on: boolean) => async (_note: string, tag: string) => {
    if (network === "down") throw new TypeError("Failed to fetch");
    if (!tagsAnswer) return new Promise(() => {});
    if (on) tagged.add(tag);
    else tagged.delete(tag);
    return {};
  };
  actions.addTag.mockReset().mockImplementation(change(true));
  actions.removeTag.mockReset().mockImplementation(change(false));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("words typed just before a tag is ticked and the page reloaded", () => {
  it("shows the words and the tag on a page read before they were saved, and typing on loses nothing", async () => {
    await load(readNow());
    type(" Newest words.");
    tagsAnswer = false;
    await tick();
    // The new page is read as the old one goes, before either has reached the server.
    const read = readNow();
    window.dispatchEvent(new Event("pagehide"));
    await settle();
    tagsAnswer = true;
    await load(read);

    expect(field().value).toBe("Start. Newest words.");
    expect(hasTag()).toBe(true);
    expect(tagged.has(craft.id)).toBe(true);

    type(" And more.");
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(row.body).toBe("Start. Newest words. And more.");
  });

  it("does so when the app sends the kept words itself while the note is on its way", async () => {
    await load(readNow());
    network = "down";
    type(" Newest words.");
    window.dispatchEvent(new Event("pagehide"));
    await settle();
    const read = readNow();
    network = "up";
    await load(read);

    expect(row.body).toBe("Start. Newest words.");
    expect(field().value).toBe("Start. Newest words.");
    type(" And more.");
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(row.body).toBe("Start. Newest words. And more.");
  });

  it("keeps a vault note's words and its Tags line together", async () => {
    row = { ...row, body: "Tags: [[habits|#habits]]\n\nStart.", scaffold: undefined };
    const { shapeOf } = await vi.importActual<typeof import("@/lib/vault/scaffold")>("@/lib/vault/scaffold");
    row.scaffold = shapeOf(row.body, { title: row.title, source: "" });
    await load(readNow());
    type(" Newest words.");
    await tick();
    const read = readNow();
    window.dispatchEvent(new Event("pagehide"));
    await settle();
    await load(read);
    expect(field().value).toContain("Start. Newest words.");
    type(" And more.");
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(row.body).toContain("#craft");
    expect(row.body).toContain("Start. Newest words. And more.");
  });

  it("never saves an older copy over newer words: a page still on one in another tab, or long after, has its own set aside", async () => {
    await load(readNow());
    const read = readNow();
    type(" Newest words.");
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(row.body).toBe("Start. Newest words.");
    // Another tab has none of this one's memory.
    sessionStorage.clear();
    await load(read);
    type(" Typed on the old page.");
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(row.body).toBe("Start. Newest words.");
    expect(field().value).toBe("Start. Newest words.");
    expect(screen.getByText(/Typed on the old page/)).toBeTruthy();
  });

  it("shows a change made somewhere else since, not the words this tab saved before it", async () => {
    await load(readNow());
    type(" Newest words.");
    await act(() => vi.advanceTimersByTimeAsync(300));
    row = { ...row, body: "Changed on the phone." };
    await load(readNow());
    expect(field().value).toBe("Changed on the phone.");
    type(" And here.");
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(row.body).toBe("Changed on the phone. And here.");
  });

  it("keeps the words through signing out, offline, for their writer only", async () => {
    await load(readNow());
    network = "down";
    type(" Newest words.");
    await tick();
    const { clearScopes } = await import("@/lib/kept-store");
    clearScopes();
    network = "up";
    const read = readNow();
    await load(read, { writer: "u2:w2" });
    expect(field().value).toBe("Start.");
    expect(row.body).toBe("Start.");
    await load(read);
    expect(field().value).toBe("Start. Newest words.");
    expect(row.body).toBe("Start. Newest words.");
  });
});

describe("a tag changed just before the page went", () => {
  const vaultNote = async (line: string) => {
    row = { ...row, body: `${line}\n\nStart.`, scaffold: undefined };
    const { shapeOf } = await vi.importActual<typeof import("@/lib/vault/scaffold")>("@/lib/vault/scaffold");
    row.scaffold = shapeOf(row.body, { title: row.title, source: "" });
  };
  /** Changes the tag, and loses both its answer and its second sending. */
  async function changeAndFail() {
    await load(readNow());
    tagsAnswer = false;
    await tick();
    window.dispatchEvent(new Event("pagehide"));
    await settle();
    const refuse = async () => ({ error: "That didn't save. Try again." });
    actions.addTag.mockImplementation(refuse);
    actions.removeTag.mockImplementation(refuse);
    await load(readNow());
    await act(() => vi.advanceTimersByTimeAsync(300));
  }

  it("leaves a vault note's Tags line without a tag that did not save the second time either", async () => {
    await vaultNote("Tags: [[habits|#habits]]");
    await changeAndFail();
    expect(hasTag()).toBe(false);
    expect(row.body).toBe("Tags: [[habits|#habits]]\n\nStart.");
  });

  it("keeps the tag on that line when taking it off did not save the second time either", async () => {
    await vaultNote("Tags: [[craft|#craft]]");
    tagged.add(craft.id);
    await changeAndFail();
    expect(hasTag()).toBe(true);
    expect(row.body).toContain("#craft");
  });

  it("does not show a tag deleted since", async () => {
    await load(readNow());
    await tick();
    await settle();
    expect(tagged.has(craft.id)).toBe(true);
    const { forgetTag } = await import("@/lib/notes/tag-changes");
    forgetTag(craft);
    tagged.clear();
    await load(readNow());
    expect(hasTag()).toBe(false);
  });
});
