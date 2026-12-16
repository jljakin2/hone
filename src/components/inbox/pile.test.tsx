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
vi.mock("./image-store", () => ({
  holdImage: (...args: unknown[]) => holdImage(...args),
  releaseImage: (...args: unknown[]) => releaseImage(...args),
  heldImages: (...args: unknown[]) => heldImages(...args),
  clearImages: vi.fn(),
}));

const { Pile, PileFromServer } = await import("./pile");
const { inboxCount } = await import("./inbox-count");
const { openScope } = await import("./capture-store");

function card(id: string, fields: Partial<PileCard> = {}): PileCard {
  return { id, title: "", body: "", createdAt: "2026-12-15T00:00:00Z", images: [], previews: [], ...fields };
}

/** The inbox as the page puts it together: the empty space, and the pile streamed in. */
function inbox(initial: PileCard[] = []) {
  return (
    <Pile>
      <PileFromServer initial={initial} workspaceId="w1" />
    </Pile>
  );
}

const captures = () => screen.getByRole("list", { name: "Captures" });
const cardItems = () => [...captures().children] as HTMLElement[];
const cardText = (item: HTMLElement) => within(item).getByRole<HTMLTextAreaElement>("textbox", { name: "Capture" });
const composer = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "New capture" });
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Pile", () => {
  it("puts the cursor in the empty space, keeps what is typed with no save step, and settles it into the pile", async () => {
    render(inbox([card("old", { body: "An older thought" })]));
    expect(document.activeElement).toBe(composer());
    expect(screen.queryByRole("button", { name: /save|add to inbox/i })).toBeNull();

    fireEvent.change(composer(), { target: { value: "A loose thought" } });
    const [key] = Object.keys(localStorage);
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ body: "A loose thought" });
    await waitFor(() => expect(saveCapture).toHaveBeenCalledWith("u1", expect.any(String), "A loose thought", expect.any(String)));

    fireEvent.blur(composer());
    expect(cardItems()).toHaveLength(2);
    expect(cardText(cardItems()[0]).value).toBe("A loose thought");
    expect(composer().value).toBe("");
    expect(captures().dataset.measured).toBe("true");
  });

  it("leaves nothing behind when the empty space is left empty, and takes back what was typed and cleared", async () => {
    render(inbox());
    fireEvent.blur(composer());
    expect(cardItems()).toHaveLength(0);

    fireEvent.change(composer(), { target: { value: "Gone soon" } });
    await waitFor(() => expect(saveCapture).toHaveBeenCalled());
    fireEvent.change(composer(), { target: { value: "" } });
    fireEvent.keyDown(composer(), { key: "Escape" });
    fireEvent.blur(composer());
    await waitFor(() => expect(removeCapture).toHaveBeenCalledWith(saveCapture.mock.calls[0][1]));
    expect(cardItems()).toHaveLength(0);
  });

  it("says quietly on the card when a save has not gone through, and keeps the words", async () => {
    saveCapture.mockResolvedValue({ error: "That didn't save." });
    render(inbox());
    fireEvent.change(composer(), { target: { value: "Offline thought" } });
    await screen.findByText("Not saved yet. Retrying.");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(composer().value).toBe("Offline thought");
  });

  it("says why on the card, and stops, when the words can never be kept as they are, and will not file them", async () => {
    const refused = "Too long to keep as one note. Split it.";
    saveCapture.mockResolvedValue({ error: refused, refused: true });
    render(inbox([card("a", { body: "Short" })]));
    const text = cardText(cardItems()[0]);
    fireEvent.focus(text);
    fireEvent.change(text, { target: { value: "Far too long" } });
    expect(await within(cardItems()[0]).findByText(refused)).toBeTruthy();
    expect(screen.queryByText("Not saved yet. Retrying.")).toBeNull();
    expect(text.value).toBe("Far too long");

    fireEvent.click(screen.getByRole("button", { name: "Idea" }));
    await waitFor(() => expect(cardItems()).toHaveLength(1));
    expect(fileCapture).not.toHaveBeenCalled();
  });

  it("takes a card whose words are emptied away, with an undo and no question", async () => {
    render(inbox([card("a", { body: "Keep me" })]));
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
    render(inbox([card("t", { title: "Buy the book" })]));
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
    render(inbox([card("a", { images: [anImage] })]));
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
    render(inbox([card("a", { body: "Saved words" })]));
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
    render(inbox([card("a", { body: "Keep me" })]));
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
    render(inbox([card("a", { body: "Paper is slower\nso I think more" })]));
    expect(screen.queryByRole("group", { name: "File as" })).toBeNull();

    fireEvent.click(cardText(cardItems()[0]).parentElement!);
    fireEvent.focus(cardText(cardItems()[0]));
    const group = screen.getByRole("group", { name: "File as" });
    expect(screen.getByRole("textbox", { name: "Title" }).getAttribute("placeholder")).toBe("Paper is slower");
    fireEvent.click(within(group).getByRole("button", { name: "Idea" }));

    // Gone from the pile before the server has answered.
    expect(cardItems()).toHaveLength(0);
    expect(screen.getByText(/Filed to Notes\./)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open it" })).toBeNull();
    await waitFor(() => expect(fileCapture).toHaveBeenCalledWith("a", "idea", ""));
    resolveFiling({ filed: true });
    expect((await screen.findByRole("link", { name: "Open it" })).getAttribute("href")).toBe("/notes/a");
  });

  it("puts a card back and says so when filing it does not go through", async () => {
    fileCapture.mockResolvedValueOnce({ error: "That didn't save. Try again." }).mockRejectedValueOnce(new Error("offline"));
    render(inbox([card("a", { body: "Paper" })]));
    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Story" }));
    expect(cardItems()).toHaveLength(0);
    await waitFor(() => expect(cardItems()).toHaveLength(1));
    expect(screen.getByRole("alert").textContent).toBe("That didn't save. Try again.");

    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Story" }));
    await screen.findByText("That didn't file. Try again.");
    expect(cardItems()).toHaveLength(1);
  });

  it("asks for a title in place, with no wait, when the capture has no words", () => {
    render(inbox([card("a", { images: [anImage] })]));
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
    expect(cardItems()).toHaveLength(0);
  });

  it("files with the kind already picked when Enter is pressed in the title, and otherwise moves to the kinds", async () => {
    render(inbox([card("a", { images: [anImage] }), card("b", { body: "Words", createdAt: "2026-12-14T00:00:00Z" })]));
    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Quote" }));
    const title = screen.getByRole("textbox", { name: "Title" });
    fireEvent.change(title, { target: { value: "A sign by the river" } });
    fireEvent.keyDown(title, { key: "Enter" });
    await waitFor(() => expect(fileCapture).toHaveBeenCalledWith("a", "quote", "A sign by the river"));
    expect(cardItems()).toHaveLength(1);

    fireEvent.focus(cardText(cardItems()[0]));
    const other = screen.getByRole("textbox", { name: "Title" });
    fireEvent.change(other, { target: { value: "Its own title" } });
    fireEvent.keyDown(other, { key: "Enter" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Idea" }));
    expect(fileCapture).toHaveBeenCalledTimes(1);
  });

  it("keeps the inbox's count in step with the pile, from when the pile arrives until the inbox closes", async () => {
    const { unmount } = render(
      <Pile>
        <PileFromServer initial={[card("a", { body: "One" }), card("b", { body: "Two" })]} workspaceId="w1" />
      </Pile>,
    );
    expect(inboxCount()).toBe(2);
    fireEvent.change(composer(), { target: { value: "Three" } });
    fireEvent.blur(composer());
    expect(inboxCount()).toBe(3);
    fireEvent.change(cardText(cardItems()[1]), { target: { value: "" } });
    fireEvent.blur(cardText(cardItems()[1]));
    expect(inboxCount()).toBe(2);
    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Idea" }));
    expect(inboxCount()).toBe(1);
    unmount();
    expect(inboxCount()).toBeNull();
  });

  it("does not count the pile before it has arrived", () => {
    render(<Pile />);
    expect(inboxCount()).toBeNull();
  });

  it("shows a link as its address at once, and its page's title and site once read", async () => {
    previewLinks.mockResolvedValue({
      previews: [{ url: "https://example.com/new", title: "New page", siteName: "Example" }],
    });
    render(
      inbox([
        card("a", {
          body: "https://example.com/slow",
          previews: [{ url: "https://example.com/slow", title: "Reading slowly", siteName: "Example Reading" }],
        }),
        card("b", { body: "See https://www.example.org/" }),
      ]),
    );
    expect(screen.getByRole("link", { name: /Reading slowly/ }).textContent).toContain("Example Reading");
    expect(screen.getByRole("link", { name: /example\.org/ }).textContent).toBe("example.orgexample.org");

    fireEvent.change(composer(), { target: { value: "https://example.com/new" } });
    expect(screen.getByRole("link", { name: /example\.com\/new/ })).toBeTruthy();
    await screen.findByRole("link", { name: /New page/ });
  });

  it("shows a photo the moment it is picked, uploads it behind, and takes it away with an undo", async () => {
    render(inbox());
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
    fireEvent.focus(composer());
    fireEvent.click(await screen.findByRole("button", { name: "Remove image" }));
    expect(screen.queryByRole("img")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getAllByRole("img", { name: "Image in this capture" })).toHaveLength(1);
  });

  it("puts the cursor back in the words when picking a photo is called off", () => {
    render(inbox());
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
    fireEvent.paste(composer(), { clipboardData: { files: [photo()], getData: () => "" } });
    await waitFor(() => expect(holdImage).toHaveBeenCalledTimes(1));
    const [held] = holdImage.mock.calls[0] as [{ key: string; scope: string; noteId: string; file: Blob }];
    expect(held).toMatchObject({ scope: "u1:w1", file: expect.any(File) });
    await waitFor(() => expect(uploadImage).toHaveBeenCalledWith("u1", "w1", held.noteId, held.key, expect.anything(), expect.anything()));
    expect(releaseImage).not.toHaveBeenCalled();
    finish({ image: { ...anImage, id: "img1" } });
    await waitFor(() => expect(releaseImage).toHaveBeenCalledWith(held.key));
  });

  it("sends again, in its own card, an image a reload cut off, making its capture if it is missing", async () => {
    const file = photo();
    heldImages.mockResolvedValue([{ key: "k1", scope: "u1:w1", noteId: "n1", createdAt: "2026-12-16T00:00:00Z", file }]);
    render(inbox([card("a", { body: "Older", createdAt: "2026-12-14T00:00:00Z" })]));
    await waitFor(() => expect(cardItems()).toHaveLength(2));
    expect(heldImages).toHaveBeenCalledWith("u1:w1");
    expect(within(cardItems()[0]).getAllByRole("img", { name: "Image in this capture" })).toHaveLength(1);
    await waitFor(() => expect(releaseImage).toHaveBeenCalledWith("k1"));
    expect(holdCapture).toHaveBeenCalledWith("u1", "n1", "2026-12-16T00:00:00Z");
    expect(uploadImage).toHaveBeenCalledWith("u1", "w1", "n1", "k1", expect.anything(), expect.anything());
    expect(cardItems()).toHaveLength(2);
  });

  it("fills in a card put back from this browser once the server's pile arrives, keeping the words typed", async () => {
    let finish!: (result: unknown) => void;
    uploadImage.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    localStorage.setItem("hone:capture:u1:w1:w", JSON.stringify({ body: "Typed, not saved", createdAt: "2026-12-15T00:00:00Z" }));
    heldImages.mockResolvedValue([{ key: "k1", scope: "u1:w1", noteId: "n1", createdAt: "2026-12-16T00:00:00Z", file: photo() }]);
    const { rerender } = render(<Pile />);
    await waitFor(() => expect(cardItems()).toHaveLength(2));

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
    await waitFor(() => expect(cardText(cardItems()[0]).value).toBe("Seen on the walk"));
    expect(within(cardItems()[0]).getAllByRole("img")).toHaveLength(1);
    expect(cardText(cardItems()[1]).value).toBe("Typed, not saved");
    expect(within(cardItems()[1]).getAllByRole("img")).toHaveLength(1);
    finish({ image: recorded });
    await waitFor(() => expect(releaseImage).toHaveBeenCalledWith("k1"));
    expect(within(cardItems()[0]).getAllByRole("img")).toHaveLength(1);
  });

  it("leaves no empty card behind when its only image cannot be kept", async () => {
    heldImages.mockResolvedValue([{ key: "k1", scope: "u1:w1", noteId: "n1", createdAt: "2026-12-16T00:00:00Z", file: photo() }]);
    uploadImage.mockResolvedValue({ error: "That image didn't save. Try again." });
    render(inbox());
    await screen.findByText("That image didn't save. Try again.");
    await waitFor(() => expect(cardItems()).toHaveLength(0));
    expect(releaseImage).toHaveBeenCalledWith("k1");
    await waitFor(() => expect(removeCapture).toHaveBeenCalledWith("n1"));
  });

  it("takes back an image that cannot be used or kept, and says why", async () => {
    prepareImage.mockResolvedValueOnce({ error: "Hone can't read that image." });
    render(inbox());
    fireEvent.paste(composer(), { clipboardData: { files: [photo()], getData: () => "" } });
    expect(screen.getAllByRole("img")).toHaveLength(1);
    await screen.findByText("Hone can't read that image.");
    expect(screen.queryByRole("img")).toBeNull();

    uploadImage.mockResolvedValueOnce({ error: "That image didn't save. Try again." });
    fireEvent.paste(composer(), { clipboardData: { files: [photo()], getData: () => "" } });
    await screen.findByText("That image didn't save. Try again.");
    await waitFor(() => expect(screen.queryByRole("img")).toBeNull());
  });

  it("deletes a removed image once the undo has gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(inbox([card("a", { images: [anImage] })]));
    fireEvent.focus(cardText(cardItems()[0]));
    fireEvent.click(screen.getByRole("button", { name: "Remove image" }));
    await act(async () => {
      vi.advanceTimersByTime(7000);
    });
    expect(removeImage).toHaveBeenCalledWith("i1");
  });

  it("makes a card of its own from a paste or a drop with no capture open, and adds a drop on a card to it", async () => {
    render(inbox());
    composer().blur();

    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.assign(paste, { clipboardData: { files: [], getData: () => "Pasted words" } });
    act(() => {
      document.body.dispatchEvent(paste);
    });
    expect(cardItems()).toHaveLength(1);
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
    expect(cardItems()).toHaveLength(2);
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));

    const onCard = new Event("drop", { bubbles: true, cancelable: true });
    Object.assign(onCard, { dataTransfer: { files: [photo()] } });
    act(() => {
      cardText(cardItems()[1]).dispatchEvent(onCard);
    });
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(2));
    expect(cardItems()).toHaveLength(2);

    const empty = new Event("paste", { bubbles: true, cancelable: true });
    Object.assign(empty, { clipboardData: { files: [], getData: () => " " } });
    act(() => {
      document.body.dispatchEvent(empty);
    });
    expect(cardItems()).toHaveLength(2);
  });

  it("puts back at once words a reload cut off, saves them, and asks for the pile again", async () => {
    localStorage.setItem("hone:capture:u1:w1:lost", JSON.stringify({ body: "Cut off", createdAt: "2026-12-16T00:00:00Z" }));
    localStorage.setItem("hone:capture:u1:w1:a", JSON.stringify({ body: "Newer words", createdAt: "2026-12-15T00:00:00Z" }));
    render(inbox([card("a", { body: "Old words" })]));

    expect(cardItems().map((item) => cardText(item).value)).toEqual(["Cut off", "Newer words"]);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(saveCapture).toHaveBeenCalledWith("u1", "lost", "Cut off", "2026-12-16T00:00:00Z");
  });

  it("brings in captures the server sends that the page has not seen, but not ones filed here", async () => {
    fileCapture.mockReturnValue(new Promise(() => {}));
    const { rerender } = render(inbox([card("a", { body: "First" }), card("f", { body: "Filing" })]));
    fireEvent.focus(cardText(cardItems()[1]));
    fireEvent.click(screen.getByRole("button", { name: "Idea" }));

    rerender(
      inbox([card("b", { body: "From elsewhere", createdAt: "2026-12-16T00:00:00Z" }), card("a", { body: "First" }), card("f", { body: "Filing" })]),
    );
    expect(cardItems().map((item) => cardText(item).value)).toEqual(["From elsewhere", "First"]);
  });

  it("asks for a new address when an image's has run out", async () => {
    signImage.mockResolvedValue({ url: "https://files.test/fresh" });
    render(inbox([card("a", { images: [anImage] })]));
    fireEvent.error(screen.getByRole("img", { name: "Image in this capture" }));
    await waitFor(() =>
      expect(screen.getByRole("img", { name: "Image in this capture" }).getAttribute("src")).toBe("https://files.test/fresh"),
    );
    fireEvent.error(screen.getByRole("img", { name: "Image in this capture" }));
    expect(signImage).toHaveBeenCalledTimes(1);
  });

  it("shows one capture alone on its note's page, and refreshes the page once it is filed", async () => {
    fileCapture.mockResolvedValue({ filed: true });
    render(<Pile initial={[card("a", { title: "Heard on the train", body: "Words" })]} workspaceId="w1" alone />);
    expect(screen.queryByRole("textbox", { name: "New capture" })).toBeNull();
    expect(screen.getByText("Heard on the train")).toBeTruthy();

    fireEvent.focus(screen.getByRole("textbox", { name: "Capture" }));
    fireEvent.click(screen.getByRole("button", { name: "Story" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
