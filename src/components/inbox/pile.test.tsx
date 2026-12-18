import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PileCard } from "@/lib/notes/pile";

const refresh = vi.fn();
const router = { refresh, push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const saveCapture = vi.fn();
const removeCapture = vi.fn();
const fileCapture = vi.fn();
const removeImage = vi.fn();
const holdCapture = vi.fn();
const signImage = vi.fn();
const previewLinks = vi.fn();
vi.mock("@/lib/notes/capture-actions", () => ({
  saveCapture: (...args: unknown[]) => saveCapture(...args),
  removeCapture: (...args: unknown[]) => removeCapture(...args),
  fileCapture: (...args: unknown[]) => fileCapture(...args),
  removeImage: (...args: unknown[]) => removeImage(...args),
  holdCapture: (...args: unknown[]) => holdCapture(...args),
  signImage: (...args: unknown[]) => signImage(...args),
  previewLinks: (...args: unknown[]) => previewLinks(...args),
  recordImage: vi.fn(),
}));

const prepareImage = vi.fn();
const uploadImage = vi.fn();
vi.mock("./upload", () => ({
  prepareImage: (...args: unknown[]) => prepareImage(...args),
  uploadImage: (...args: unknown[]) => uploadImage(...args),
  startSending: () => new AbortController().signal,
  doneSending: vi.fn(),
}));

const holdImage = vi.fn();
const releaseImage = vi.fn();
const heldImages = vi.fn();
const warmImages = vi.fn();
vi.mock("./image-store", () => ({
  warmImages: () => warmImages(),
  holdImage: (...args: unknown[]) => holdImage(...args),
  releaseImage: (...args: unknown[]) => releaseImage(...args),
  heldImages: (...args: unknown[]) => heldImages(...args),
  clearImages: vi.fn(),
}));

const { InboxCapture, Pile, PileFromServer } = await import("./pile");
const { inboxCount, serveInboxCount } = await import("./inbox-count");
const { clearKept, openScope } = await import("./capture-store");
const { openCapture } = await import("./editable");
const { CaptureKey } = await import("./capture-key");
const { stubMatchMedia } = await import("@/test/match-media");

function card(id: string, fields: Partial<PileCard> = {}): PileCard {
  return { id, title: "", body: "", createdAt: "2026-12-15T00:00:00Z", images: [], previews: [], ...fields };
}

/** The inbox as the page puts it together: the table, and the pile streamed in. */
function inbox(initial: PileCard[] = []) {
  return (
    <Pile>
      <PileFromServer initial={initial} workspaceId="w1" />
    </Pile>
  );
}

/** One capture on its own note's page, where it is worked on and filed. */
function alone(one: PileCard) {
  return <Pile initial={[one]} workspaceId="w1" alone />;
}

// Hidden from assistive technology while the capture is open over it, but there.
const table = () => screen.getByRole("table", { name: "Inbox", hidden: true });
const rows = () => [...table().querySelectorAll<HTMLElement>("tbody > tr[data-row]")];
const labels = () => rows().map((row) => within(row).getByRole("link", { hidden: true }).textContent);
const captures = () => screen.getByRole("list", { name: "Captures" });
const cardItems = () => [...captures().children] as HTMLElement[];
const cardText = (item: HTMLElement) => within(item).getByRole<HTMLTextAreaElement>("textbox", { name: "Capture" });
const composer = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "New capture" });
/** Add, and the capture is open with the cursor in it. */
async function add() {
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(document.activeElement).toBe(composer()));
}
/** Escape: the capture closes. */
async function close() {
  fireEvent.keyDown(composer(), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("textbox", { name: "New capture" })).toBeNull());
}
const photo = () => new File([new Uint8Array(4)], "photo.png", { type: "image/png" });
const anImage = { id: "i1", path: "w1/a/i1.png", url: "https://files.test/i1", width: 4, height: 3 };

class Observer {
  constructor(private fit: () => void) {}
  observe() {
    this.fit();
  }
  disconnect() {}
}

beforeEach(() => {
  localStorage.clear();
  openScope("u1:w1");
  for (const mock of [
    refresh,
    saveCapture,
    removeCapture,
    fileCapture,
    removeImage,
    holdCapture,
    signImage,
    previewLinks,
    prepareImage,
    uploadImage,
    holdImage,
    releaseImage,
    heldImages,
  ]) {
    mock.mockReset();
  }
  holdCapture.mockResolvedValue({});
  holdImage.mockResolvedValue(undefined);
  releaseImage.mockResolvedValue(undefined);
  heldImages.mockResolvedValue([]);
  saveCapture.mockResolvedValue({});
  removeCapture.mockResolvedValue({});
  removeImage.mockResolvedValue({});
  fileCapture.mockResolvedValue({ filed: true });
  previewLinks.mockResolvedValue({ previews: [] });
  prepareImage.mockImplementation(async (file: File) => ({ blob: file, type: "image/png", width: 4, height: 3 }));
  uploadImage.mockResolvedValue({ image: { ...anImage, id: "img1" } });
  URL.createObjectURL = vi.fn(() => "blob:local");
  vi.stubGlobal("ResizeObserver", Observer);
});
afterEach(() => {
  cleanup();
  // No retry left waiting from one test fires in the next.
  clearKept();
  window.history.replaceState(null, "", "/");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Pile, the inbox's table and capture", () => {
  it("opens the capture on Add with the cursor in it, keeps what is typed with no save step, and puts it at the top on close", async () => {
    render(inbox([card("old", { body: "An older thought" })]));
    expect(screen.queryByRole("textbox", { name: "New capture" })).toBeNull();
    await add();
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: /^(save|add|add to inbox|done|submit)$/i })).toBeNull();

    fireEvent.change(composer(), { target: { value: "A loose thought\nand more" } });
    const [key] = Object.keys(localStorage);
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ body: "A loose thought\nand more" });
    await waitFor(() =>
      expect(saveCapture).toHaveBeenCalledWith("u1", expect.any(String), "A loose thought\nand more", expect.any(String)),
    );

    await close();
    expect(labels()).toEqual(["A loose thought", "An older thought"]);
  });

  it("makes no row and sends nothing when the capture closes empty, and takes back what was typed and cleared", async () => {
    render(inbox());
    await add();
    await close();
    expect(rows()).toHaveLength(0);
    expect(saveCapture).not.toHaveBeenCalled();
    expect(removeCapture).not.toHaveBeenCalled();
    expect(holdCapture).not.toHaveBeenCalled();

    await add();
    fireEvent.change(composer(), { target: { value: "Gone soon" } });
    await waitFor(() => expect(saveCapture).toHaveBeenCalled());
    fireEvent.change(composer(), { target: { value: "" } });
    await close();
    await waitFor(() => expect(removeCapture).toHaveBeenCalledWith(saveCapture.mock.calls[0][1]));
    expect(rows()).toHaveLength(0);
  });

  it("closes the capture on Cmd or Ctrl and Enter, and on its close button, keeping what was typed each time", async () => {
    render(inbox());
    await add();
    fireEvent.change(composer(), { target: { value: "One" } });
    fireEvent.keyDown(composer(), { key: "Enter", metaKey: true });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "New capture" })).toBeNull());
    await add();
    fireEvent.change(composer(), { target: { value: "Two" } });
    fireEvent.keyDown(composer(), { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "New capture" })).toBeNull());
    await add();
    fireEvent.change(composer(), { target: { value: "Three" } });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "New capture" })).toBeNull());
    expect(labels()).toEqual(["Three", "Two", "One"]);
  });

  it("says quietly on the row when a save has not gone through, and keeps the words", async () => {
    saveCapture.mockResolvedValue({ error: "That didn't save." });
    render(inbox());
    await add();
    fireEvent.change(composer(), { target: { value: "Offline thought" } });
    await screen.findByText("Not saved yet. Retrying.");
    expect(composer().value).toBe("Offline thought");
    await close();
    expect(within(rows()[0]).getByText("Not saved yet. Retrying.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("opens a saved row on its own page, and one the server has not taken back in the capture", async () => {
    render(inbox([card("a", { body: "Saved one" })]));
    fireEvent.click(within(rows()[0]).getByRole("link"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/notes/a"));

    saveCapture.mockResolvedValue({ error: "That didn't save." });
    await add();
    fireEvent.change(composer(), { target: { value: "Offline thought" } });
    await screen.findByText("Not saved yet. Retrying.");
    await close();
    router.push.mockClear();
    fireEvent.click(within(rows()[0]).getByRole("link"));
    expect(router.push).not.toHaveBeenCalled();
    expect(composer().value).toBe("Offline thought");
    expect(labels()).toEqual(["Saved one"]);
  });

  it("shows each row's title or first line, marks for its links and images, and when it was added, newest first", () => {
    render(
      inbox([
        card("a", { body: "First line\nsecond line", createdAt: "2026-12-16T09:05:00Z" }),
        card("b", { title: "Heard on the train", body: "Words", createdAt: "2026-12-15T00:00:00Z" }),
        card("c", { body: "See https://example.com/x", images: [anImage, { ...anImage, id: "i2" }], createdAt: "2026-12-14T00:00:00Z" }),
        card("d", { images: [anImage], createdAt: "2025-06-01T00:00:00Z" }),
      ]),
    );
    expect(labels()).toEqual(["First line", "Heard on the train", "See https://example.com/x", "Image"]);
    expect(within(rows()[0]).queryByText(/Has /)).toBeNull();
    expect(within(rows()[2]).getByText("Has a link")).toBeTruthy();
    expect(within(rows()[2]).getByText("Has 2 images")).toBeTruthy();
    expect(within(rows()[3]).getByText("Has an image")).toBeTruthy();
    expect(rows()[0].querySelector("time")!.getAttribute("datetime")).toBe("2026-12-16T09:05:00Z");
    expect(rows()[3].querySelector("time")!.textContent).toMatch(/2025$/);
    // A phone shows the month and year, short enough never to be cut off.
    expect(rows()[3].querySelector("time .md\\:hidden")!.textContent).toBe("Jun 2025");
    expect(within(rows()[1]).getByRole("link").getAttribute("href")).toBe("/notes/b");
    expect(screen.queryByRole("img")).toBeNull();
    expect(document.querySelector("[data-capture]")).toBeNull();
  });

  it("shows a quiet empty state with the N hint once the pile has arrived empty, and not before", () => {
    const { unmount } = render(<Pile />);
    expect(screen.queryByText("Nothing in the inbox.")).toBeNull();
    unmount();
    render(inbox());
    const empty = screen.getByText("Nothing in the inbox.").closest("tr")!;
    expect(empty.querySelector("kbd")!.textContent).toBe("N");
    // A phone has no N key: its line names Add, and the N line is for a keyboard.
    expect(empty.querySelector("kbd")!.closest(".max-md\\:hidden")).toBeTruthy();
    expect(within(empty).getByText("Tap Add to catch a thought.").closest(".md\\:hidden")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add" })).toBeTruthy();
  });

  it("keeps the inbox's count in step with the table, from when the pile arrives until the inbox closes", async () => {
    const { unmount } = render(inbox([card("a", { body: "One" }), card("b", { body: "Two" })]));
    expect(inboxCount()).toBe(2);
    await add();
    fireEvent.change(composer(), { target: { value: "Three" } });
    await close();
    expect(inboxCount()).toBe(3);
    unmount();
    expect(inboxCount()).toBeNull();
  });

  it("does not count the pile before it has arrived", () => {
    render(<Pile />);
    expect(inboxCount()).toBeNull();
  });

  it("shows a link in the capture as its address at once, and its page's title and site once read", async () => {
    previewLinks.mockResolvedValue({
      previews: [{ url: "https://example.com/new", title: "New page", siteName: "Example" }],
    });
    render(inbox());
    await add();
    fireEvent.change(composer(), { target: { value: "https://example.com/new" } });
    expect(screen.getByRole("link", { name: /example\.com\/new/ })).toBeTruthy();
    await screen.findByRole("link", { name: /New page/ });
  });

  it("shows a photo the moment it is picked, uploads it behind, and takes it away with an undo", async () => {
    render(inbox());
    await add();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    screen.getByRole("button", { name: "Add a photo" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Add a photo" }));
    fireEvent.change(input, { target: { files: [photo()] } });
    expect(screen.getAllByRole("img", { name: "Image in this capture" })).toHaveLength(1);
    // The cursor is back in the words, so what is typed next is kept.
    expect(document.activeElement).toBe(composer());

    await waitFor(() =>
      expect(uploadImage).toHaveBeenCalledWith("u1", "w1", expect.any(String), expect.any(String), expect.anything(), expect.anything()),
    );
    expect(saveCapture).toHaveBeenCalledWith("u1", expect.any(String), "", expect.any(String));
    fireEvent.click(await screen.findByRole("button", { name: "Remove image" }));
    expect(screen.queryByRole("img")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getAllByRole("img", { name: "Image in this capture" })).toHaveLength(1);
  });

  it("offers adding an image as a labelled button at the foot of the capture, after the words", async () => {
    render(inbox());
    await add();
    const button = screen.getByRole("button", { name: "Add a photo" });
    // Its label is on the button, not only read out.
    expect(button.textContent).toBe("Add a photo");
    expect(button.getAttribute("aria-label")).toBeNull();
    expect(composer().compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("puts the cursor back in the words when picking a photo is called off", async () => {
    render(inbox());
    await add();
    const button = screen.getByRole("button", { name: "Add a photo" });
    button.focus();
    fireEvent.click(button);
    fireEvent(document.querySelector('input[type="file"]')!, new Event("cancel"));
    expect(document.activeElement).toBe(composer());
  });

  it("keeps a picked image in this browser until it is uploaded and recorded, then lets it go", async () => {
    let finish!: (result: unknown) => void;
    uploadImage.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(inbox());
    await add();
    fireEvent.paste(composer(), { clipboardData: { files: [photo()], getData: () => "" } });
    await waitFor(() => expect(holdImage).toHaveBeenCalledTimes(1));
    const [held] = holdImage.mock.calls[0] as [{ key: string; scope: string; noteId: string; file: Blob }];
    expect(held).toMatchObject({ scope: "u1:w1", file: expect.any(File) });
    await waitFor(() => expect(uploadImage).toHaveBeenCalledWith("u1", "w1", held.noteId, held.key, expect.anything(), expect.anything()));
    expect(releaseImage).not.toHaveBeenCalled();
    finish({ image: { ...anImage, id: "img1" } });
    await waitFor(() => expect(releaseImage).toHaveBeenCalledWith(held.key));
  });

  it("keeps an image still uploading when the capture is closed, in its row, and lets it go once recorded", async () => {
    let finish!: (result: unknown) => void;
    uploadImage.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(inbox());
    await add();
    fireEvent.paste(composer(), { clipboardData: { files: [photo()], getData: () => "" } });
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));
    await close();
    expect(within(rows()[0]).getByText("Has an image")).toBeTruthy();
    expect(labels()).toEqual(["Image"]);
    finish({ image: { ...anImage, id: "img1" } });
    await waitFor(() => expect(releaseImage).toHaveBeenCalledTimes(1));
    expect(within(rows()[0]).getByText("Has an image")).toBeTruthy();
    expect(removeCapture).not.toHaveBeenCalled();
  });

  it("sends again, in its own row, an image a reload cut off, making its capture if it is missing", async () => {
    const file = photo();
    heldImages.mockResolvedValue([{ key: "k1", scope: "u1:w1", noteId: "n1", createdAt: "2026-12-16T00:00:00Z", file }]);
    render(inbox([card("a", { body: "Older", createdAt: "2026-12-14T00:00:00Z" })]));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(heldImages).toHaveBeenCalledWith("u1:w1");
    expect(within(rows()[0]).getByText("Has an image")).toBeTruthy();
    await waitFor(() => expect(releaseImage).toHaveBeenCalledWith("k1"));
    expect(holdCapture).toHaveBeenCalledWith("u1", "n1", "2026-12-16T00:00:00Z");
    expect(uploadImage).toHaveBeenCalledWith("u1", "w1", "n1", "k1", expect.anything(), expect.anything());
    expect(rows()).toHaveLength(2);
  });

  it("fills in a row put back from this browser once the server's pile arrives, keeping the words typed", async () => {
    let finish!: (result: unknown) => void;
    uploadImage.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    localStorage.setItem("hone:capture:u1:w1:w", JSON.stringify({ body: "Typed, not saved", createdAt: "2026-12-15T00:00:00Z" }));
    heldImages.mockResolvedValue([{ key: "k1", scope: "u1:w1", noteId: "n1", createdAt: "2026-12-16T00:00:00Z", file: photo() }]);
    const { rerender } = render(<Pile />);
    await waitFor(() => expect(rows()).toHaveLength(2));

    // The server has the image's capture with its words and the image already recorded,
    // and the other capture with an image the browser did not know of.
    const recorded = { ...anImage, id: "r1", path: "w1/n1/k1.png" };
    rerender(
      <Pile>
        <PileFromServer
          initial={[
            card("n1", { body: "Seen on the walk", createdAt: "2026-12-16T00:00:00Z", images: [recorded] }),
            card("w", { body: "Saved before", createdAt: "2026-12-15T00:00:00Z", images: [anImage] }),
          ]}
          workspaceId="w1"
        />
      </Pile>,
    );
    await waitFor(() => expect(labels()[0]).toBe("Seen on the walk"));
    expect(within(rows()[0]).getByText("Has an image")).toBeTruthy();
    expect(labels()[1]).toBe("Typed, not saved");
    expect(within(rows()[1]).getByText("Has an image")).toBeTruthy();
    finish({ image: recorded });
    await waitFor(() => expect(releaseImage).toHaveBeenCalledWith("k1"));
    expect(within(rows()[0]).getByText("Has an image")).toBeTruthy();
  });

  it("leaves no empty row behind when its only image cannot be kept", async () => {
    heldImages.mockResolvedValue([{ key: "k1", scope: "u1:w1", noteId: "n1", createdAt: "2026-12-16T00:00:00Z", file: photo() }]);
    uploadImage.mockResolvedValue({ error: "That image didn't save. Try again." });
    render(inbox());
    await screen.findByText("That image didn't save. Try again.");
    await waitFor(() => expect(rows()).toHaveLength(0));
    expect(releaseImage).toHaveBeenCalledWith("k1");
    await waitFor(() => expect(removeCapture).toHaveBeenCalledWith("n1"));
  });

  it("takes back an image that cannot be used or kept, and says why", async () => {
    prepareImage.mockResolvedValueOnce({ error: "Hone can't read that image." });
    render(inbox());
    await add();
    fireEvent.paste(composer(), { clipboardData: { files: [photo()], getData: () => "" } });
    expect(screen.getAllByRole("img")).toHaveLength(1);
    await screen.findByText("Hone can't read that image.");
    expect(screen.queryByRole("img")).toBeNull();

    uploadImage.mockResolvedValueOnce({ error: "That image didn't save. Try again." });
    fireEvent.paste(composer(), { clipboardData: { files: [photo()], getData: () => "" } });
    await screen.findByText("That image didn't save. Try again.");
    await waitFor(() => expect(screen.queryByRole("img")).toBeNull());
  });

  it("makes a row of its own from a paste or a drop with the capture closed, and adds a drop to the capture while it is open", async () => {
    render(inbox());

    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.assign(paste, { clipboardData: { files: [], getData: () => "Pasted words" } });
    act(() => {
      document.body.dispatchEvent(paste);
    });
    expect(labels()).toEqual(["Pasted words"]);
    await waitFor(() => expect(saveCapture).toHaveBeenCalledWith("u1", expect.any(String), "Pasted words", expect.any(String)));

    const over = new Event("dragover", { bubbles: true, cancelable: true });
    Object.assign(over, { dataTransfer: { types: ["Files"] } });
    act(() => {
      document.body.dispatchEvent(over);
    });
    expect(over.defaultPrevented).toBe(true);

    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.assign(drop, { dataTransfer: { files: [photo()] } });
    act(() => {
      document.body.dispatchEvent(drop);
    });
    expect(rows()).toHaveLength(2);
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));

    // With the capture open, a drop anywhere joins it.
    await add();
    const onCapture = new Event("drop", { bubbles: true, cancelable: true });
    Object.assign(onCapture, { dataTransfer: { files: [photo()] } });
    act(() => {
      document.body.dispatchEvent(onCapture);
    });
    expect(screen.getAllByRole("img", { name: "Image in this capture" })).toHaveLength(1);
    expect(rows()).toHaveLength(2);
    await close();
    expect(rows()).toHaveLength(3);

    const empty = new Event("paste", { bubbles: true, cancelable: true });
    Object.assign(empty, { clipboardData: { files: [], getData: () => " " } });
    act(() => {
      document.body.dispatchEvent(empty);
    });
    expect(rows()).toHaveLength(3);
  });

  it("puts back at once words a reload cut off, saves them, and asks for the pile again", async () => {
    localStorage.setItem("hone:capture:u1:w1:lost", JSON.stringify({ body: "Cut off", createdAt: "2026-12-16T00:00:00Z" }));
    localStorage.setItem("hone:capture:u1:w1:a", JSON.stringify({ body: "Newer words", createdAt: "2026-12-15T00:00:00Z" }));
    render(inbox([card("a", { body: "Old words" })]));

    expect(labels()).toEqual(["Cut off", "Newer words"]);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(saveCapture).toHaveBeenCalledWith("u1", "lost", "Cut off", "2026-12-16T00:00:00Z");
  });

  it("brings in captures the server sends that the page has not seen, but not twice the one still being written", async () => {
    const { rerender } = render(inbox([card("a", { body: "First" })]));
    await add();
    fireEvent.change(composer(), { target: { value: "Being written" } });
    await waitFor(() => expect(saveCapture).toHaveBeenCalled());
    const writing = saveCapture.mock.calls[0][1] as string;

    rerender(
      inbox([
        card(writing, { body: "Being written", createdAt: "2026-12-16T01:00:00Z" }),
        card("b", { body: "From elsewhere", createdAt: "2026-12-16T00:00:00Z" }),
        card("a", { body: "First" }),
      ]),
    );
    expect(labels()).toEqual(["From elsewhere", "First"]);
    await close();
    expect(labels()).toHaveLength(3);
    expect(labels().filter((label) => label === "Being written")).toHaveLength(1);
  });

  it("opens the capture on arrival when asked to, and when N asks while the inbox is open", async () => {
    window.history.replaceState(null, "", "/inbox?new");
    render(inbox());
    await waitFor(() => expect(document.activeElement).toBe(composer()));
    expect(window.location.search).toBe("");
    await close();

    act(() => openCapture());
    await waitFor(() => expect(document.activeElement).toBe(composer()));
  });
});

describe("InboxCapture, the capture on every page", () => {
  it("opens the capture in place on another page, and counts what it catches in the sidebar at once", async () => {
    saveCapture.mockResolvedValue({});
    act(() => serveInboxCount(3));
    render(
      <InboxCapture workspaceId="w1">
        <p>Notecards</p>
      </InboxCapture>,
    );
    act(() => openCapture());
    await waitFor(() => expect(document.activeElement).toBe(composer()));
    expect(screen.getByText("Notecards")).toBeTruthy();
    fireEvent.change(composer(), { target: { value: "Caught away" } });
    await close();
    expect(inboxCount()).toBe(4);
    // The server's count follows once the capture is saved.
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(saveCapture).toHaveBeenCalledWith(expect.anything(), expect.any(String), "Caught away", expect.any(String));
  });

  it("keeps a row the server may not have yet, and drops one it no longer has, as one filed on its own page", async () => {
    let landed: (result: unknown) => void = () => {};
    saveCapture.mockReturnValue(new Promise((resolve) => (landed = resolve)));
    const page = (cards: PileCard[]) => (
      <InboxCapture workspaceId="w1">
        <Pile>
          <PileFromServer initial={cards} workspaceId="w1" />
        </Pile>
      </InboxCapture>
    );
    const { rerender } = render(page([card("filed", { body: "Filed on its own page" })]));
    expect(labels()).toEqual(["Filed on its own page"]);
    await add();
    fireEvent.change(composer(), { target: { value: "Just caught" } });
    await close();
    expect(labels()).toEqual(["Just caught", "Filed on its own page"]);
    // Its save has not landed: kept, whatever an older answer from the server says.
    rerender(page([]));
    expect(labels()).toEqual(["Just caught"]);
    await act(async () => landed({}));
    rerender(page([card("other", { body: "Other" })]));
    expect(labels()).toEqual(["Other"]);
  });

  it("closes the capture on an Esc held while it opened, and loses nothing typed after an N pressed as the last one closed", async () => {
    render(
      <InboxCapture workspaceId="w1">
        <CaptureKey />
        <Pile>
          <PileFromServer initial={[]} workspaceId="w1" />
        </Pile>
      </InboxCapture>,
    );
    // N, then the words and Esc, all before the capture's field has the cursor.
    fireEvent.keyDown(window, { key: "n" });
    for (const key of ["H", "i", "Escape"]) fireEvent.keyDown(window, { key });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "New capture" })).toBeNull());
    expect(labels()).toEqual(["Hi"]);

    // N straight after the last capture closed, and the words typed after it.
    for (const key of ["n", "Y", "o", "u", "Escape"]) fireEvent.keyDown(window, { key });
    await waitFor(() => expect(labels()).toEqual(["You", "Hi"]));
  });

  it.each([
    ["Esc", () => fireEvent.keyDown(composer(), { key: "Escape" })],
    ["Cmd and Enter", () => fireEvent.keyDown(composer(), { key: "Enter", metaKey: true })],
    [
      "the close button",
      () => {
        // A click leaves the cursor on the button it pressed.
        const button = screen.getByRole("button", { name: "Close" });
        button.focus();
        fireEvent.click(button);
      },
    ],
    [
      "Esc, leaving the cursor on the dialog itself",
      () => {
        fireEvent.keyDown(composer(), { key: "Escape" });
        document.querySelector<HTMLElement>("[data-capture-dialog]")!.focus();
      },
    ],
  ])(
    "takes N and the words after it into a new capture the moment the last one is closed with %s, while it is still closing",
    async (_way, closeIt) => {
      // The dialog's closing animation is still running when N comes.
      const animation = { finished: new Promise(() => {}), effect: { getTiming: () => ({ duration: 150, iterations: 1 }) } };
      vi.stubGlobal("BASE_UI_ANIMATIONS_DISABLED", false);
      Element.prototype.getAnimations = () => [animation as unknown as Animation];
      try {
        render(
          <>
            <CaptureKey />
            {inbox()}
          </>,
        );
        await add();
        fireEvent.change(composer(), { target: { value: "First" } });
        act(closeIt);
        // Keys go where the cursor is, as a keyboard sends them.
        for (const key of ["n", "N", "e", "x", "t"]) fireEvent.keyDown(document.activeElement ?? document.body, { key });
        await waitFor(() => expect(document.activeElement).toBe(composer()));
        await waitFor(() => expect(composer().value).toBe("Next"));
        expect(labels()).toEqual(["First"]);
      } finally {
        delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
      }
    },
  );

  it("does not make a fresh capture in the closing dialog, where its field would take the cursor and an N", async () => {
    const animation = { finished: new Promise(() => {}), effect: { getTiming: () => ({ duration: 150, iterations: 1 }) } };
    vi.stubGlobal("BASE_UI_ANIMATIONS_DISABLED", false);
    Element.prototype.getAnimations = () => [animation as unknown as Animation];
    try {
      render(inbox());
      await add();
      const field = composer();
      fireEvent.change(field, { target: { value: "First" } });
      const button = screen.getByRole("button", { name: "Close" });
      button.focus();
      fireEvent.click(button);
      // The dialog is still closing, a few frames on, with the same field in it.
      for (let frame = 0; frame < 3; frame++) await act(() => new Promise(requestAnimationFrame));
      expect(screen.getByRole("textbox", { name: "New capture", hidden: true })).toBe(field);
      expect(document.activeElement).not.toBe(field);
      expect(labels()).toEqual(["First"]);
    } finally {
      delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
    }
  });

  it("takes N the moment an empty capture closes", async () => {
    const animation = { finished: new Promise(() => {}), effect: { getTiming: () => ({ duration: 150, iterations: 1 }) } };
    vi.stubGlobal("BASE_UI_ANIMATIONS_DISABLED", false);
    Element.prototype.getAnimations = () => [animation as unknown as Animation];
    try {
      render(
        <>
          <CaptureKey />
          {inbox()}
        </>,
      );
      await add();
      fireEvent.keyDown(composer(), { key: "Escape" });
      for (const key of ["n", "H", "i"]) fireEvent.keyDown(document.activeElement ?? document.body, { key });
      await waitFor(() => expect(composer().value).toBe("Hi"));
      expect(document.activeElement).toBe(composer());
    } finally {
      delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
    }
  });

  it("does not open a row's page, or its capture, once the writer has left the inbox before its save landed", async () => {
    let landed: (result: unknown) => void = () => {};
    saveCapture.mockReturnValue(new Promise((resolve) => (landed = resolve)));
    const page = (onInbox: boolean) => (
      <InboxCapture workspaceId="w1">
        {onInbox ? (
          <Pile>
            <PileFromServer initial={[]} workspaceId="w1" />
          </Pile>
        ) : (
          <p>Essays</p>
        )}
      </InboxCapture>
    );
    const { rerender } = render(page(true));
    await add();
    fireEvent.change(composer(), { target: { value: "Slow to save" } });
    await close();
    fireEvent.click(within(rows()[0]).getByRole("link"));
    expect(within(rows()[0]).getByText("Opening…")).toBeTruthy();
    rerender(page(false));
    await act(async () => landed({}));
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox", { name: "New capture" })).toBeNull();
  });

  it("lists a capture still open once, when the writer comes to the inbox while writing it", async () => {
    const page = (onInbox: boolean) => (
      <InboxCapture workspaceId="w1">
        {onInbox ? (
          <Pile>
            <PileFromServer initial={[]} workspaceId="w1" />
          </Pile>
        ) : (
          <p>Essays</p>
        )}
      </InboxCapture>
    );
    const { rerender } = render(page(false));
    act(() => openCapture());
    await waitFor(() => expect(document.activeElement).toBe(composer()));
    fireEvent.change(composer(), { target: { value: "Half typed" } });
    rerender(page(true));
    expect(rows()).toHaveLength(0);
    await close();
    expect(labels()).toEqual(["Half typed"]);
  });

  it("opens this browser's image store before any image is picked, so one picked just before a reload is already kept", () => {
    warmImages.mockClear();
    render(
      <InboxCapture workspaceId="w1">
        <p>Notecards</p>
      </InboxCapture>,
    );
    expect(warmImages).toHaveBeenCalledTimes(1);
  });

  it("waits on no save: with every one held back, N opens, a closed capture is the top row, and a row shows it is opening", async () => {
    const never = new Promise<never>(() => {});
    saveCapture.mockReturnValue(never);
    uploadImage.mockReturnValue(never);
    render(
      <InboxCapture workspaceId="w1">
        <Pile>
          <PileFromServer initial={[card("old", { body: "Older" })]} workspaceId="w1" />
        </Pile>
      </InboxCapture>,
    );
    act(() => openCapture());
    await waitFor(() => expect(document.activeElement).toBe(composer()));
    fireEvent.change(composer(), { target: { value: "Held back" } });
    fireEvent.paste(composer(), { clipboardData: { files: [photo()], getData: () => "" } });
    await screen.findByRole("img", { name: "Image in this capture" });
    await close();
    expect(labels()).toEqual(["Held back", "Older"]);

    fireEvent.click(within(rows()[0]).getByRole("link"));
    expect(within(rows()[0]).getByText("Opening…")).toBeTruthy();
    expect(rows()[0].getAttribute("aria-busy")).toBe("true");
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("The capture on a phone", () => {
  const inDrawer = (element: Element) => element.closest("[data-slot=drawer-popup]") !== null;

  it("opens on arrival at phone width as a drawer, with the cursor and every key typed while it opened", async () => {
    const media = stubMatchMedia(true);
    window.history.replaceState(null, "", "/inbox");
    // N and the words, pressed while the page was still loading.
    const early = { pressed: "/inbox", at: Date.now(), keys: ["H", "i", " ", "t", "h", "e", "r", "e"].map((key) => ({ key })), stop() {} };
    (window as { honeEarlyKey?: unknown }).honeEarlyKey = early;
    try {
      render(
        <>
          <CaptureKey />
          {inbox()}
        </>,
      );
      await waitFor(() => expect(document.activeElement).toBe(composer()));
      const field = composer();
      expect(inDrawer(field)).toBe(true);
      await waitFor(() => expect(field.value).toBe("Hi there"));

      // The window crossing the phone's width while it is open swaps nothing.
      media.set(false);
      for (let frame = 0; frame < 3; frame++) await act(() => new Promise(requestAnimationFrame));
      expect(composer()).toBe(field);
      expect(document.activeElement).toBe(field);
      expect(field.value).toBe("Hi there");
      expect(inDrawer(field)).toBe(true);
      await close();
      expect(labels()).toEqual(["Hi there"]);
    } finally {
      delete (window as { honeEarlyKey?: unknown }).honeEarlyKey;
    }
  });

  it.each([
    ["a tap outside", () => fireEvent.click(document.querySelector("[data-slot=drawer-overlay]")!)],
    ["Escape", () => fireEvent.keyDown(composer(), { key: "Escape" })],
    ["its close button", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
  ])("closes the drawer on %s, making what was typed the top row", async (_way, closeIt) => {
    stubMatchMedia(true);
    render(inbox([card("old", { body: "Older" })]));
    await add();
    expect(inDrawer(composer())).toBe(true);
    fireEvent.change(composer(), { target: { value: "From the phone" } });
    act(closeIt);
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "New capture" })).toBeNull());
    expect(labels()).toEqual(["From the phone", "Older"]);
    expect(saveCapture).toHaveBeenCalledWith(expect.anything(), expect.any(String), "From the phone", expect.any(String));
  });
});

describe("Pile, one capture alone on its note's page", () => {
  it("says why on the card, and stops, when the words can never be kept as they are, and will not file them", async () => {
    const refused = "Too long to keep as one note. Split it.";
    saveCapture.mockResolvedValue({ error: refused, refused: true });
    render(alone(card("a", { body: "Short" })));
    const text = cardText(cardItems()[0]);
    fireEvent.focus(text);
    fireEvent.change(text, { target: { value: "Far too long" } });
    expect(await within(cardItems()[0]).findByText(refused)).toBeTruthy();
    expect(screen.queryByText("Not saved yet. Retrying.")).toBeNull();
    expect(text.value).toBe("Far too long");

    fireEvent.click(screen.getByRole("button", { name: "Idea" }));
    await screen.findByRole("alert");
    expect(fileCapture).not.toHaveBeenCalled();
  });

  it("takes a card whose words are emptied away, with an undo and no question", async () => {
    render(alone(card("a", { body: "Keep me" })));
    const text = cardText(cardItems()[0]);
    fireEvent.focus(text);
    fireEvent.change(text, { target: { value: "" } });
    fireEvent.blur(text);

    expect(screen.getByText("Removed.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(removeCapture).toHaveBeenCalledWith("a"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(cardText(cardItems()[0]).value).toBe("Keep me");
    await waitFor(() => expect(saveCapture).toHaveBeenCalledWith("u1", "a", "Keep me", "2026-12-15T00:00:00Z"));
  });

  it("keeps a note caught with a title and no words, and offers that title when it is filed", () => {
    render(alone(card("t", { title: "Buy the book" })));
    const text = cardText(cardItems()[0]);
    fireEvent.focus(text);
    expect(screen.getByRole("textbox", { name: "Title" }).getAttribute("placeholder")).toBe("Buy the book");
    fireEvent.blur(text);
    expect(screen.queryByText("Removed.")).toBeNull();
    expect(removeCapture).not.toHaveBeenCalled();
  });

  it("deletes an image taken out of a card before the card left empty, and undoes only once the delete is done", async () => {
    let deleted!: () => void;
    removeCapture.mockReturnValueOnce(new Promise((resolve) => (deleted = () => resolve({}))));
    render(alone(card("a", { images: [anImage] })));
    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Remove image" }));
    fireEvent.blur(cardText(cardItems()[0]));

    await waitFor(() => expect(removeCapture).toHaveBeenCalledWith("a"));
    expect(removeImage).toHaveBeenCalledWith("i1");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await Promise.resolve();
    expect(saveCapture).not.toHaveBeenCalled();
    deleted();
    await waitFor(() => expect(saveCapture).toHaveBeenCalledWith("u1", "a", "", "2026-12-15T00:00:00Z"));
  });

  it("does not file words that have not been saved, and says so", async () => {
    saveCapture.mockResolvedValue({ error: "That didn't save." });
    render(alone(card("a", { body: "Saved words" })));
    const text = cardText(cardItems()[0]);
    fireEvent.focus(text);
    fireEvent.change(text, { target: { value: "Saved words and newer ones" } });
    fireEvent.click(screen.getByRole("button", { name: "Idea" }));
    await screen.findByText("Not saved yet, so not filed. Try again in a moment.");
    expect(fileCapture).not.toHaveBeenCalled();
    expect(cardItems()).toHaveLength(1);
  });

  it("drops an emptied card for good once the undo has gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(alone(card("a", { body: "Keep me" })));
    const text = cardText(cardItems()[0]);
    fireEvent.focus(text);
    fireEvent.change(text, { target: { value: " " } });
    fireEvent.blur(text);
    await act(async () => {
      vi.advanceTimersByTime(7000);
    });
    expect(cardItems()).toHaveLength(0);
  });

  it("files a picked-up card at once with a kind, titled by its first line unless given one", async () => {
    let resolveFiling!: (result: { filed: true }) => void;
    fileCapture.mockReturnValue(new Promise((resolve) => (resolveFiling = resolve)));
    render(alone(card("a", { body: "Paper is slower\nso I think more" })));
    expect(screen.queryByRole("group", { name: "File as" })).toBeNull();

    fireEvent.click(cardText(cardItems()[0]).parentElement!);
    fireEvent.focus(cardText(cardItems()[0]));
    const group = screen.getByRole("group", { name: "File as" });
    expect(screen.getByRole("textbox", { name: "Title" }).getAttribute("placeholder")).toBe("Paper is slower");
    fireEvent.click(within(group).getByRole("button", { name: "Idea" }));

    // Filed on the screen before the server has answered.
    expect(screen.getByText(/Filed to Notes\./)).toBeTruthy();
    await waitFor(() => expect(fileCapture).toHaveBeenCalledWith("a", "idea", ""));
    resolveFiling({ filed: true });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("says so when filing does not go through", async () => {
    fileCapture.mockResolvedValueOnce({ error: "That didn't save. Try again." }).mockRejectedValueOnce(new Error("offline"));
    render(alone(card("a", { body: "Paper" })));
    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Story" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("That didn't save. Try again."));
    expect(cardItems()).toHaveLength(1);

    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Story" }));
    await screen.findByText("That didn't file. Try again.");
    expect(cardItems()).toHaveLength(1);
  });

  it("asks for a title in place, with no wait, when the capture has no words", () => {
    render(alone(card("a", { images: [anImage] })));
    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Quote" }));

    const title = screen.getByRole("textbox", { name: "Title" });
    expect(document.activeElement).toBe(title);
    expect(title.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toBe("Give it a title.");
    expect(fileCapture).not.toHaveBeenCalled();

    fireEvent.change(title, { target: { value: "A sign by the river" } });
    expect(title.getAttribute("aria-invalid")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Quote" }));
    expect(screen.getByText(/Filed to Notes\./)).toBeTruthy();
  });

  it("files with the kind already picked when Enter is pressed in the title, and otherwise moves to the kinds", async () => {
    const { unmount } = render(alone(card("a", { images: [anImage] })));
    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Quote" }));
    const title = screen.getByRole("textbox", { name: "Title" });
    fireEvent.change(title, { target: { value: "A sign by the river" } });
    fireEvent.keyDown(title, { key: "Enter" });
    await waitFor(() => expect(fileCapture).toHaveBeenCalledWith("a", "quote", "A sign by the river"));
    unmount();

    render(alone(card("b", { body: "Words" })));
    fireEvent.focus(cardText(cardItems()[0]));
    const other = screen.getByRole("textbox", { name: "Title" });
    fireEvent.change(other, { target: { value: "Its own title" } });
    fireEvent.keyDown(other, { key: "Enter" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Idea" }));
    expect(fileCapture).toHaveBeenCalledTimes(1);
  });

  it("shows a link as its address at once, and its page's title and site once read", () => {
    render(
      alone(
        card("a", {
          body: "https://example.com/slow and https://www.example.org/",
          previews: [{ url: "https://example.com/slow", title: "Reading slowly", siteName: "Example Reading" }],
        }),
      ),
    );
    expect(screen.getByRole("link", { name: /Reading slowly/ }).textContent).toContain("Example Reading");
    expect(screen.getByRole("link", { name: /example\.org/ }).textContent).toBe("example.orgexample.org");
  });

  it("deletes a removed image once the undo has gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(alone(card("a", { images: [anImage] })));
    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Remove image" }));
    await act(async () => {
      vi.advanceTimersByTime(7000);
    });
    expect(removeImage).toHaveBeenCalledWith("i1");
  });

  it("asks for a new address when an image's has run out", async () => {
    signImage.mockResolvedValue({ url: "https://files.test/fresh" });
    render(alone(card("a", { images: [anImage] })));
    fireEvent.error(screen.getByRole("img", { name: "Image in this capture" }));
    await waitFor(() =>
      expect(screen.getByRole("img", { name: "Image in this capture" }).getAttribute("src")).toBe("https://files.test/fresh"),
    );
    fireEvent.error(screen.getByRole("img", { name: "Image in this capture" }));
    expect(signImage).toHaveBeenCalledTimes(1);
  });

  it("shows one capture alone on its note's page, and refreshes the page once it is filed", async () => {
    fileCapture.mockResolvedValue({ filed: true });
    render(alone(card("a", { title: "Heard on the train", body: "Words" })));
    expect(screen.queryByRole("textbox", { name: "New capture" })).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("Heard on the train")).toBeTruthy();

    fireEvent.focus(screen.getByRole("textbox", { name: "Capture" }));
    fireEvent.click(screen.getByRole("button", { name: "Story" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
