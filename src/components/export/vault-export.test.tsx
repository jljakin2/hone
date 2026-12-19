import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { strFromU8, unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ExportNote } from "@/lib/vault/export";

const exportNotes = vi.fn();
const exportLinks = vi.fn();
const exportTags = vi.fn();
const exportFiles = vi.fn();
vi.mock("@/lib/vault/actions", () => ({
  exportFiles: (after: string | null) => exportFiles(after),
  exportTags: () => exportTags(),
  exportNotes: (after: string | null) => exportNotes(after),
  exportLinks: () => exportLinks(),
}));

const { VaultExport } = await import("./vault-export");

function note(id: string, fields: Partial<ExportNote>): ExportNote {
  return {
    id,
    title: id,
    body: "",
    kind: "idea",
    inInbox: false,
    source: null,
    sourcePath: null,
    frontmatter: null,
    tags: [],
    images: [],
    createdAt: "2026-12-15T00:00:00Z",
    ...fields,
  };
}

function row(label: string) {
  return screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent;
}

let downloaded: { name: string; blob: Blob } | null = null;

beforeEach(() => {
  exportNotes.mockResolvedValue({
    notes: [
      note("a", { title: "A", sourcePath: "A.md", body: "See [[B]]", tags: ["one"] }),
      note("b", { title: "B", sourcePath: "ideas/B.md" }),
      note("c", { title: "Why? Because", kind: null, inInbox: true }),
    ],
    last: null,
  });
  exportLinks.mockResolvedValue([
    ["a", "b"],
    ["b", "c"],
  ]);
  exportTags.mockResolvedValue(["one", "alpha"]);
  exportFiles.mockResolvedValue({ files: [], last: null });
  downloaded = null;
  URL.createObjectURL = vi.fn(() => "blob:export");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    const blob = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as Blob;
    downloaded = { name: this.download, blob };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("VaultExport", () => {
  it("shows what will go out and every difference before downloading", async () => {
    render(<VaultExport />);

    await screen.findByRole("heading", { name: "What will go out" });
    expect(row("Notes")).toBe("3, 1 made in Hone");
    expect(row("Tags")).toBe("1, 1 on no note left out");
    expect(row("Links")).toBe("2");
    expect(screen.queryByText("Images", { selector: "dt" })).toBeNull();
    expect(row("Different from the vault")).toBe("4");

    const differences = within(screen.getByRole("list", { name: "Differences" }));
    expect(differences.getAllByRole("listitem").map((item) => item.querySelector("span")?.textContent)).toEqual([
      "Workspace",
      "A.md",
      "ideas/B.md",
      "Why- Because.md",
    ]);
    expect(differences.getByText("1 link made in Hone added under “## Links”.")).toBeTruthy();
    expect(differences.getByText("Tags on no note aren’t exported: alpha. A vault keeps tags only on notes.")).toBeTruthy();
    expect(differences.getByText("In the inbox: it comes back filed as an idea.")).toBeTruthy();
  });

  it("downloads the notes as a .zip of Markdown files", async () => {
    render(<VaultExport />);
    fireEvent.click(await screen.findByRole("button", { name: "Download 3 notes" }));

    await screen.findByText("Downloaded hone-notes.zip.");
    expect(downloaded?.name).toBe("hone-notes.zip");
    const files = unzipSync(new Uint8Array(await downloaded!.blob.arrayBuffer()));
    expect(Object.keys(files)).toEqual(["A.md", "ideas/B.md", "Why- Because.md"]);
    expect(strFromU8(files["A.md"])).toBe("---\ntags:\n  - one\n---\nSee [[B]]");
  });

  it("puts each note's images in the .zip beside the notes, and says how many", async () => {
    const bytes = new Uint8Array([137, 80, 78, 71]);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(bytes));
    exportNotes.mockResolvedValue({
      notes: [note("c", { title: "River", body: "River", images: [{ name: "a1.png", url: "https://files.test/a1" }] })],
      last: null,
    });
    exportLinks.mockResolvedValue([]);
    render(<VaultExport />);

    fireEvent.click(await screen.findByRole("button", { name: "Download 1 note" }));
    expect(row("Images")).toBe("1");
    expect(globalThis.fetch).toHaveBeenCalledWith("https://files.test/a1");
    const files = unzipSync(new Uint8Array(await downloaded!.blob.arrayBuffer()));
    expect(Object.keys(files)).toEqual(["River.md", "attachments/a1.png"]);
    expect(strFromU8(files["River.md"])).toBe("River\n\n![[a1.png]]\n");
    expect(files["attachments/a1.png"]).toEqual(bytes);
  });

  it("writes each vault image back to its own path, and lists one it cannot fetch rather than leave it out", async () => {
    const bytes = new Uint8Array([137, 80, 78, 71]);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).endsWith("gone") ? new Response(null, { status: 404 }) : new Response(bytes),
    );
    exportNotes.mockResolvedValue({ notes: [note("a", { title: "A", sourcePath: "A.md", body: "![[d.png]]" })], last: null });
    exportLinks.mockResolvedValue([]);
    exportFiles
      .mockResolvedValueOnce({ files: [{ path: "ideas/d.png", url: "https://files.test/d" }], last: "f1" })
      .mockResolvedValueOnce({ files: [{ path: "gone.gif", url: "https://files.test/gone" }], last: null });
    render(<VaultExport />);

    fireEvent.click(await screen.findByRole("button", { name: "Download 1 note" }));
    expect(exportFiles.mock.calls).toEqual([[null], ["f1"]]);
    expect(row("Vault images")).toBe("1, 1 left out");
    const leftOut = screen.getByRole("list", { name: "Left out of the download" });
    expect(within(leftOut).getByText("gone.gif")).toBeTruthy();
    expect(within(leftOut).getByText("It could not be read from storage.")).toBeTruthy();
    const files = unzipSync(new Uint8Array(await downloaded!.blob.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(["A.md", "ideas/d.png"]);
    expect(files["ideas/d.png"]).toEqual(bytes);
  });

  it("says the notes cannot be read when an image cannot be", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 404 }));
    exportNotes.mockResolvedValue({
      notes: [note("c", { title: "River", images: [{ name: "a1.png", url: "https://files.test/a1" }] })],
      last: null,
    });
    exportLinks.mockResolvedValue([]);
    render(<VaultExport />);

    await screen.findByText("Your notes could not be read. Try again.");
  });

  it("reads the notes a page at a time", async () => {
    exportNotes
      .mockResolvedValueOnce({ notes: [note("a", { title: "A" })], last: "a" })
      .mockResolvedValueOnce({ notes: [note("b", { title: "B" })], last: null });
    exportLinks.mockResolvedValue([]);
    render(<VaultExport />);

    await screen.findByRole("button", { name: "Download 2 notes" });
    expect(exportNotes.mock.calls).toEqual([[null], ["a"]]);
  });

  it("says when there is nothing to export", async () => {
    exportNotes.mockResolvedValue({ notes: [], last: null });
    exportLinks.mockResolvedValue([]);
    render(<VaultExport />);

    await screen.findByText("There are no notes to export yet.");
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
  });

  it("says when the notes cannot be read, and tries again", async () => {
    exportNotes.mockRejectedValueOnce(new Error("offline"));
    render(<VaultExport />);

    await screen.findByText("Your notes could not be read. Try again.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("button", { name: "Download 3 notes" });
  });
});
