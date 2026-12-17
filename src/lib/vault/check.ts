import type { VaultFile } from "./plan";

// Tells, from the paths alone and before any file is read, whether the writer
// picked their vault or a folder around it, inside it, or beside it. A vault
// is the folder that holds Obsidian's settings folder, `.obsidian`.

export type FolderCheck =
  | { ok: true; picked: string | null; vaultAtTop: boolean }
  | { ok: false; problem: "several vaults"; picked: string | null; vaults: string[] }
  | { ok: false; problem: "vault inside"; picked: string | null; vault: string }
  | { ok: false; problem: "no notes"; picked: string | null; files: number };

/** The picked folder's name, when every file sits in it, and each path inside it. */
function split(paths: string[]): { picked: string | null; inside: string[][] } {
  const parts = paths.map((path) => path.replace(/^\/+/, "").split("/"));
  const root = parts[0]?.[0];
  const shared = parts.every((one) => one.length > 1 && one[0] === root);
  return shared ? { picked: root, inside: parts.map((one) => one.slice(1)) } : { picked: null, inside: parts };
}

export function checkFolder(paths: string[]): FolderCheck {
  const { picked, inside } = split(paths);
  const found = new Set<string>();
  for (const parts of inside) {
    const settings = parts.indexOf(".obsidian");
    // One inside a hidden folder, such as `.trash/`, is not a vault the writer keeps.
    const hidden = parts.slice(0, settings).some((part) => part.startsWith("."));
    if (settings >= 0 && settings < parts.length - 1 && !hidden) found.add(parts.slice(0, settings).join("/"));
  }
  // A vault inside another vault belongs to it.
  const within = (vault: string, other: string) => other === "" || vault.startsWith(`${other}/`);
  const vaults = new Set([...found].filter((vault) => ![...found].some((other) => other !== vault && within(vault, other))));

  if (vaults.has("")) return { ok: true, picked, vaultAtTop: true };
  if (vaults.size > 1) return { ok: false, problem: "several vaults", picked, vaults: [...vaults].sort() };
  if (vaults.size === 1) return { ok: false, problem: "vault inside", picked, vault: [...vaults][0] };

  const notes = inside.some((parts) => /\.md$/i.test(parts.at(-1)!) && !parts.some((part) => part.startsWith(".")));
  if (!notes) return { ok: false, problem: "no notes", picked, files: paths.length };
  return { ok: true, picked, vaultAtTop: false };
}

/** The files of one vault inside the picked folder, with paths as if that vault had been picked. */
export function narrowToVault(files: VaultFile[], vault: string): VaultFile[] {
  const { inside } = split(files.map((file) => file.path));
  const depth = vault.split("/").length;
  const prefix = `${vault}/`;
  return files.flatMap((file, index) => {
    const path = inside[index].join("/");
    if (!path.startsWith(prefix)) return [];
    return [{ ...file, path: inside[index].slice(depth - 1).join("/") }];
  });
}

/** Every link in the folder, each target once per note, whether or not it is found. */
export function countLinks(notes: { links: string[] }[]) {
  return notes.reduce((sum, note) => sum + new Set(note.links.map((target) => target.toLowerCase())).size, 0);
}

/**
 * A folder inside a vault: no `.obsidian` at its top, and at least three of
 * its links, a third or more of them, point at notes that are not in it.
 * Vaults often link to notes not written yet, so a few missing links are fine.
 */
export function looksLikePartOfAVault({ vaultAtTop, links, missing }: { vaultAtTop: boolean; links: number; missing: number }) {
  return !vaultAtTop && missing >= 3 && missing * 3 >= links;
}
