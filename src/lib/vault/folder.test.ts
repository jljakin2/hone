import { describe, expect, it } from "vitest";

import { filesFromDrop, filesFromList } from "./folder";

function file(name: string, text: string, relativePath = "") {
  const made = new File([text], name);
  Object.defineProperty(made, "webkitRelativePath", { value: relativePath });
  return made;
}

describe("filesFromList", () => {
  it("keeps each file's path inside the picked folder", async () => {
    const [first, second] = filesFromList([file("a.md", "A", "Vault/a.md"), file("b.md", "B")]);
    expect(first.path).toBe("Vault/a.md");
    expect(second.path).toBe("b.md");
    expect(await first.text()).toBe("A");
  });
});

type FakeEntry = { isFile: boolean; isDirectory: boolean; fullPath: string };

function fileEntry(fullPath: string, text: string) {
  return {
    isFile: true,
    isDirectory: false,
    fullPath,
    file: (resolve: (file: File) => void) => resolve(file(fullPath.split("/").pop()!, text)),
  };
}

/** A folder that hands out its entries a few at a time, as browsers do. */
function folderEntry(fullPath: string, entries: FakeEntry[]) {
  return {
    isFile: false,
    isDirectory: true,
    fullPath,
    createReader: () => {
      const left = [...entries];
      return { readEntries: (resolve: (batch: FakeEntry[]) => void) => resolve(left.splice(0, 2)) };
    },
  };
}

function dropped(entries: (FakeEntry | null)[]) {
  return entries.map((entry) => ({ webkitGetAsEntry: () => entry })) as unknown as DataTransferItemList;
}

describe("filesFromDrop", () => {
  it("walks a dropped folder, however deep and however many entries it hands out at once", async () => {
    const vault = folderEntry("/Vault", [
      fileEntry("/Vault/a.md", "A"),
      fileEntry("/Vault/b.md", "B"),
      folderEntry("/Vault/ideas", [fileEntry("/Vault/ideas/c.md", "C")]),
    ]);

    const files = await filesFromDrop(dropped([vault, null]));
    expect(files.map((f) => f.path)).toEqual(["/Vault/a.md", "/Vault/b.md", "/Vault/ideas/c.md"]);
    expect(await files[2].text()).toBe("C");
  });
});
