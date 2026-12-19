import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getImportState = vi.fn();
const importNotes = vi.fn();
const importLinks = vi.fn();
const importFiles = vi.fn();
vi.mock("@/lib/vault/actions", () => ({
  getImportState: () => getImportState(),
  importNotes: (batch: unknown) => importNotes(batch),
  importLinks: (batch: unknown) => importLinks(batch),
  importFiles: (batch: unknown) => importFiles(batch),
}));

// Files are sent straight to Storage from the browser; a test stands in for the sending.
const sendFile = vi.fn();
vi.mock("@/lib/vault/files", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/vault/files")>()),
  sendFile: (_bucket: unknown, workspace: string, file: { path: string }) => sendFile(workspace, file),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ storage: { from: () => ({}) } }) }));

// The real device unless a test stands in a phone.
const phone = vi.hoisted(() => ({ device: null as import("./device").Device | null }));
vi.mock("./device", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./device")>();
  return { ...actual, useDevice: () => phone.device ?? actual.useDevice() };
});

const { VaultImport } = await import("./vault-import");

function file(path: string, text: string | Uint8Array) {
  const made = new File([text as BlobPart], path.split("/").pop()!);
  Object.defineProperty(made, "webkitRelativePath", { value: path });
  return made;
}

const vault = [
  file("Vault/A.md", "#one [[B]] [[Missing]]"),
  file("Vault/B.md", "B"),
  file("Vault/pic.heic", ""),
];

function choose(files: File[]) {
  fireEvent.change(screen.getByLabelText("Choose a folder"), { target: { files } });
}

function row(label: string) {
  const term = screen.getAllByText(label, { selector: "dt" })[0];
  return term.nextElementSibling?.textContent;
}

const sentRow = (path: string, bytes: number) => ({
  row: { path, storagePath: `w1/${path}`, type: "image/png", bytes, width: 1, height: 1 },
});

beforeEach(() => {
  getImportState.mockResolvedValue({ workspace: "w1", paths: [], tags: [], files: [] });
  importFiles.mockImplementation(async (rows: unknown[]) => ({ files: rows.length }));
  sendFile.mockImplementation(async (_workspace: string, planned: { path: string; size: number }) =>
    sentRow(planned.path, planned.size),
  );
  importNotes.mockResolvedValue({ notes: 2, tags: 1 });
  importLinks.mockResolvedValue({ links: 1 });
});
afterEach(() => {
  phone.device = null;
  cleanup();
  vi.clearAllMocks();
});

describe("VaultImport", () => {
  it("lets the folder picker choose a whole folder", () => {
    render(<VaultImport />);
    expect(screen.getByLabelText("Choose a folder").hasAttribute("webkitdirectory")).toBe(true);
  });

  it("shows what will come in, imports on confirm, then shows what came in", async () => {
    render(<VaultImport />);
    choose(vault);

    await screen.findByRole("heading", { name: "What will come in" });
    expect(row("Notes")).toBe("2 new");
    expect(row("Tags")).toBe("1 new");
    expect(row("Links")).toBe("1 new");
    expect(row("Links to missing files")).toBe("1");
    expect(row("Not brought in")).toBe("1");
    expect(within(screen.getByRole("list", { name: "Links to missing files" })).getByText(/Missing/)).toBeTruthy();
    expect(importNotes).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Import 2 notes" }));
    await screen.findByRole("heading", { name: "Import finished" });
    expect(row("Notes")).toBe("2 brought in");
    expect(row("Tags")).toBe("1 created");
    expect(row("Links")).toBe("1 made");
    expect(importLinks).toHaveBeenCalledWith([["A.md", "B.md"]]);
    expect(screen.getByRole("link", { name: "Open Notecards" }).getAttribute("href")).toBe("/notecards");

    fireEvent.click(screen.getByRole("button", { name: "Import another folder" }));
    expect(screen.getByLabelText("Choose a folder")).toBeTruthy();
  });

  it("carries on from the batch that failed when the writer tries again", async () => {
    importLinks.mockResolvedValueOnce({ error: "That didn't save. Try again." });
    render(<VaultImport />);
    choose(vault);

    fireEvent.click(await screen.findByRole("button", { name: "Import 2 notes" }));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { name: "Import finished" });
    expect(importNotes).toHaveBeenCalledTimes(1);
    expect(importLinks).toHaveBeenCalledTimes(2);
  });

  it("lets the writer leave an import that keeps failing", async () => {
    importNotes.mockRejectedValue(new Error("offline"));
    render(<VaultImport />);
    choose(vault);

    fireEvent.click(await screen.findByRole("button", { name: "Import 2 notes" }));
    fireEvent.click(await screen.findByRole("button", { name: "Choose another folder" }));
    expect(screen.getByLabelText("Choose a folder")).toBeTruthy();
  });

  it("says when everything is already here, and offers nothing to import", async () => {
    getImportState.mockResolvedValue({ workspace: "w1", paths: ["A.md", "B.md"], tags: ["one"], files: [] });
    render(<VaultImport />);
    choose(vault);

    await screen.findByText("Everything in this folder is already here.");
    expect(row("Notes")).toBe("0 new, 2 already here");
    expect(screen.queryByRole("button", { name: /^Import/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Choose another folder" }));
    expect(screen.getByLabelText("Choose a folder")).toBeTruthy();
  });

  it("says what was picked when a folder has no Markdown notes, before reading anything", async () => {
    render(<VaultImport />);
    choose([file("Vault/pic.png", "")]);

    await screen.findByText(
      "You picked “Vault”: 1 file, and it is not a Markdown note. Choose your vault: the folder with your vault’s name.",
    );
    expect(getImportState).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Import/ })).toBeNull();
    expect(screen.getByLabelText("Choose a folder")).toBeTruthy();
  });

  it("counts the files in a folder with no notes", async () => {
    render(<VaultImport />);
    choose([file("Downloads/budget.csv", "a,b"), file("Downloads/receipt.txt", "paid")]);

    await screen.findByText(
      "You picked “Downloads”: 2 files, and none is a Markdown note. Choose your vault: the folder with your vault’s name.",
    );
    expect(getImportState).not.toHaveBeenCalled();
  });

  it("warns that a folder whose links point outside it may be part of a vault, and still offers the import", async () => {
    render(<VaultImport />);
    choose([file("ideas/A.md", "[[B]] [[C]] [[D]]"), file("ideas/B.md", "[[E]] [[F]]")]);

    await screen.findByText(
      "You picked “ideas”. It has no .obsidian folder, and 4 of its 5 links point to notes outside it, so it may be a folder inside your vault. To bring in the whole vault, choose the folder that holds “ideas”.",
    );
    expect(screen.getByRole("button", { name: "Import 2 notes" })).toBeTruthy();
  });

  it("shows no warning for a vault picked at its top", async () => {
    render(<VaultImport />);
    choose([file("Vault/.obsidian/app.json", "{}"), file("Vault/A.md", "[[B]] [[C]] [[D]]")]);

    await screen.findByRole("button", { name: "Import 1 note" });
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("wraps long, unbroken folder names rather than widening the page", async () => {
    const long = "ZettelkastenResearchAndReadingNotesFromTwentyTwentyFourOnwardsKeptInOneVaul";
    render(<VaultImport />);
    choose([file(`${long}/Inner/.obsidian/app.json`, "{}"), file(`${long}/Inner/A.md`, "A"), file(`${long}/x.md`, "x")]);

    const message = await screen.findByText(new RegExp(`You picked “${long}”`));
    expect(message.className).toContain("wrap-anywhere");
    const take = screen.getByRole("button", { name: "Bring in “Inner” only" });
    expect(take.className).toContain("max-w-full");
    expect(take.parentElement?.className).toContain("flex-wrap");

    cleanup();
    render(<VaultImport />);
    choose([file(`${long}/A.md`, "[[B]] [[C]] [[D]]"), file(`${long}/B.md`, "[[E]] [[F]]")]);
    expect((await screen.findByText(/may be a folder inside your vault/)).className).toContain("wrap-anywhere");
  });

  it("says a vault needs a computer, with no picker, on a phone that cannot pick a folder", () => {
    phone.device = { os: "other", phone: true, canPickFolder: false };
    render(<VaultImport />);

    expect(screen.getByText("Bringing in a vault needs a computer.")).toBeTruthy();
    expect(screen.queryByLabelText("Choose a folder")).toBeNull();
    expect(screen.queryByText("Drop a folder here, or")).toBeNull();
  });

  it("offers the picker without the drop box or the guide on a phone that can pick a folder", () => {
    phone.device = { os: "ios", phone: true, canPickFolder: true };
    render(<VaultImport />);

    expect(screen.getByText("A computer is the surest way to bring in a vault.")).toBeTruthy();
    expect(screen.getByLabelText("Choose a folder")).toBeTruthy();
    expect(screen.queryByText("Drop a folder here, or")).toBeNull();
    expect(screen.queryByRole("button", { name: "Where is my vault?" })).toBeNull();
  });

  it("reads right for a single file that is not a note", async () => {
    render(<VaultImport />);
    choose([file("pic.png", "")]);

    await screen.findByText(
      "You picked 1 file, and it is not a Markdown note. Choose your vault: the folder with your vault’s name.",
    );
  });

  it("brings in the one vault inside a folder picked above it, without picking again", async () => {
    render(<VaultImport />);
    choose([file("Docs/Notes/.obsidian/app.json", "{}"), file("Docs/Notes/A.md", "A"), file("Docs/other.md", "x")]);

    fireEvent.click(await screen.findByRole("button", { name: "Bring in “Notes” only" }));
    await screen.findByRole("button", { name: "Import 1 note" });
  });

  it("names two vaults that share a folder name by their paths", async () => {
    render(<VaultImport />);
    choose([file("All/A/Notes/.obsidian/app.json", "{}"), file("All/B/Notes/.obsidian/app.json", "{}")]);

    await screen.findByText("You picked “All”. It holds 2 vaults: A/Notes and B/Notes. Choose one of them.");
    expect(screen.getByRole("button", { name: "Bring in “B/Notes” only" })).toBeTruthy();
  });

  it("names vaults past five without a button each", async () => {
    render(<VaultImport />);
    choose(["A", "B", "C", "D", "E", "F"].map((name) => file(`All/${name}/.obsidian/app.json`, "{}")));

    await screen.findByText("You picked “All”. It holds 6 vaults: A, B, C, D, E and F. Choose one of them.");
    expect(screen.queryByRole("button", { name: /^Bring in/ })).toBeNull();
  });

  it("wraps a long reason inside its list", async () => {
    render(<VaultImport />);
    choose([file("Vault/A.md", `#${"g".repeat(61)}`)]);

    const reason = await screen.findByText(/is over 60 characters/);
    expect(reason.className).toContain("break-words");
  });

  it("says when a folder is empty or cannot be read", async () => {
    render(<VaultImport />);
    choose([]);
    await screen.findByText("That folder is empty.");

    getImportState.mockRejectedValue(new Error("offline"));
    choose(vault);
    await screen.findByText("That folder could not be read. Try again.");
  });

  it("reads a folder dropped on it", async () => {
    render(<VaultImport />);
    const entry = {
      isFile: true,
      isDirectory: false,
      fullPath: "/Vault/A.md",
      file: (resolve: (made: File) => void) => resolve(file("A.md", "A")),
    };
    const zone = screen.getByText("Drop a folder here, or").parentElement!;
    fireEvent.dragOver(zone);
    fireEvent.dragLeave(zone);
    fireEvent.drop(zone, { dataTransfer: { types: ["Files"], items: [{ webkitGetAsEntry: () => entry }] } });

    await screen.findByRole("button", { name: "Import 1 note" });
  });

  it("reads a folder dropped anywhere on the page, not only on the box", async () => {
    render(<VaultImport />);
    const entry = {
      isFile: true,
      isDirectory: false,
      fullPath: "/Vault/A.md",
      file: (resolve: (made: File) => void) => resolve(file("A.md", "A")),
    };
    fireEvent.drop(screen.getByRole("heading", { name: "Import notes" }), {
      dataTransfer: { types: ["Files"], items: [{ webkitGetAsEntry: () => entry }] },
    });

    await screen.findByRole("button", { name: "Import 1 note" });
  });

  it("leaves a drag of text alone, keeping what the page says", async () => {
    render(<VaultImport />);
    choose([file("Vault/pic.png", "")]);
    const message = await screen.findByText(/You picked “Vault”/);

    fireEvent.drop(screen.getByRole("heading", { name: "Import notes" }), {
      dataTransfer: { types: ["text/plain"], items: [] },
    });
    expect(message.isConnected).toBe(true);
    expect(screen.queryByText("That folder is empty.")).toBeNull();
  });

  it("says when a dropped folder cannot be read", async () => {
    render(<VaultImport />);
    const entry = {
      isFile: true,
      isDirectory: false,
      fullPath: "/Vault/A.md",
      file: (_resolve: unknown, reject: (error: Error) => void) => reject(new Error("denied")),
    };
    const zone = screen.getByText("Drop a folder here, or").parentElement!;
    fireEvent.drop(zone, { dataTransfer: { types: ["Files"], items: [{ webkitGetAsEntry: () => entry }] } });

    await screen.findByText("That folder could not be read. Try again.");
  });
});

describe("VaultImport, for images", () => {
  const bytes = (n: number) => new Uint8Array(n);
  const images = (count: number, each = 1_500_000) =>
    [
      file("Vault/A.md", "A"),
      ...Array.from({ length: count }, (_, i) => file(`Vault/img/${String(i).padStart(2, "0")}.png`, bytes(each))),
    ];

  it("counts the images and their total size before anything is sent", async () => {
    getImportState.mockResolvedValue({ workspace: "w1", paths: [], tags: [], files: ["img/02.png"] });
    render(<VaultImport />);
    choose([...vault, ...images(3).slice(1)]);

    await screen.findByRole("heading", { name: "What will come in" });
    expect(row("Images")).toBe("2 new, 3.0 MB, 1 already here");
    expect(screen.getByRole("button", { name: "Import 2 notes and 2 images" })).toBeTruthy();
    expect(sendFile).not.toHaveBeenCalled();
  });

  it("shows how many files and how much of their size has gone while it works, and asks before the page is left", async () => {
    const waiting: Array<() => void> = [];
    sendFile.mockImplementation(
      (_workspace: string, planned: { path: string; size: number }) =>
        new Promise((resolve) => waiting.push(() => resolve(sentRow(planned.path, planned.size)))),
    );
    render(<VaultImport />);
    choose(images(6));

    fireEvent.click(await screen.findByRole("button", { name: "Import 1 note and 6 images" }));
    await screen.findByText("Files 0 of 6, 0 bytes of 9.0 MB");
    expect(screen.getByText("Keep this page open until it finishes.")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Images sent" })).toBeTruthy();
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);

    await act(async () => waiting.shift()!());
    expect(screen.getByRole("status").textContent).toBe("Files 1 of 6, 1.5 MB of 9.0 MB");
    await act(async () => waiting.splice(0).forEach((send) => send()));
    await screen.findByText("Files 4 of 6, 6.0 MB of 9.0 MB");
    await act(async () => waiting.splice(0).forEach((send) => send()));

    await screen.findByRole("heading", { name: "Import finished" });
    expect(row("Images")).toBe("6 brought in, 9.0 MB");
    const after = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it("carries on from the files that failed when the writer tries again, recording none twice", async () => {
    importFiles.mockResolvedValueOnce({ files: 4 }).mockResolvedValueOnce({ error: "That didn't save. Try again." });
    render(<VaultImport />);
    choose(images(6));

    fireEvent.click(await screen.findByRole("button", { name: "Import 1 note and 6 images" }));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { name: "Import finished" });

    const recorded = importFiles.mock.calls.map(([rows]) => (rows as { path: string }[]).map((row) => row.path));
    expect(recorded).toEqual([
      ["img/00.png", "img/01.png", "img/02.png", "img/03.png"],
      ["img/04.png", "img/05.png"],
      ["img/04.png", "img/05.png"],
    ]);
    // The first four were not sent again.
    expect(sendFile.mock.calls.map(([, planned]) => planned.path)).toEqual([
      "img/00.png",
      "img/01.png",
      "img/02.png",
      "img/03.png",
      "img/04.png",
      "img/05.png",
      "img/04.png",
      "img/05.png",
    ]);
    expect(row("Images")).toBe("6 brought in, 9.0 MB");
  });

  it("lists by name, with why, an image found unreadable on the way", async () => {
    sendFile.mockImplementation(async (_workspace: string, planned: { path: string; size: number }) =>
      planned.path === "img/01.png" ? { skipped: "Could not be read." } : sentRow(planned.path, planned.size),
    );
    render(<VaultImport />);
    choose([...images(2), file("Vault/clip.mp4", "")]);

    fireEvent.click(await screen.findByRole("button", { name: "Import 1 note and 2 images" }));
    await screen.findByRole("heading", { name: "Import finished" });
    expect(row("Images")).toBe("1 brought in, 1.5 MB");
    expect(row("Not brought in")).toBe("2");
    const list = screen.getByRole("list", { name: "Not brought in" });
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "clip.mp4Video. Videos don’t come in yet.",
      "img/01.pngCould not be read.",
    ]);
  });
});
