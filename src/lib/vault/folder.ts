import type { VaultFile } from "./plan";

// Turns what the browser hands over, a picked folder or a dropped one, into
// files with their paths and sizes. Their contents are read only later.

function fromFile(path: string, file: File): VaultFile {
  return { path, size: file.size, text: () => file.text(), blob: async () => file };
}

export function filesFromList(list: ArrayLike<File>): VaultFile[] {
  return Array.from(list, (file) => fromFile(file.webkitRelativePath || file.name, file));
}

function entriesOf(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = folder.createReader();
  const all: FileSystemEntry[] = [];
  // A reader hands out entries in batches until it hands out none.
  return new Promise((resolve, reject) => {
    const next = () =>
      reader.readEntries((batch) => {
        if (!batch.length) return resolve(all);
        all.push(...batch);
        next();
      }, reject);
    next();
  });
}

async function walk(entry: FileSystemEntry): Promise<VaultFile[]> {
  if (entry.isDirectory) {
    const children = await entriesOf(entry as FileSystemDirectoryEntry);
    return (await Promise.all(children.map(walk))).flat();
  }
  const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
  return [fromFile(entry.fullPath, file)];
}

export async function filesFromDrop(items: DataTransferItemList): Promise<VaultFile[]> {
  const entries = Array.from(items, (item) => item.webkitGetAsEntry()).filter((entry) => entry !== null);
  return (await Promise.all(entries.map(walk))).flat();
}
