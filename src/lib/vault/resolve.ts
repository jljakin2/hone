export const byPath = (a: string, b: string) => {
  const one = a.toLowerCase();
  const other = b.toLowerCase();
  if (one !== other) return one < other ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
};

function folderOf(path: string): string {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}

/** Joins a relative path onto a folder, reading . and .. as a file system does. */
function join(folder: string, relative: string): string | null {
  const parts = folder ? folder.split("/") : [];
  for (const part of relative.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}

/**
 * Finds the file a link points at, as Obsidian does: first beside the linking
 * note, then from the top of the vault, then any file whose path ends with the
 * link, the shortest first. Case does not matter. A link to a note may leave
 * off its `.md`; a link to any other file, such as an image, names it whole.
 */
export function resolver(files: { path: string }[], { notes = true } = {}) {
  const byLowerPath = new Map(files.map((file) => [file.path.toLowerCase(), file.path]));
  const shortestFirst = [...byLowerPath.keys()].sort((a, b) => a.length - b.length || byPath(a, b));

  return (from: string, target: string): string | null => {
    const file = !notes || /\.md$/i.test(target) ? target : `${target}.md`;
    const candidates = file.startsWith("/") ? [join("", file)] : [join(folderOf(from), file), join("", file)];
    for (const candidate of candidates) {
      const found = candidate && byLowerPath.get(candidate.toLowerCase());
      if (found) return found;
    }
    const tail = `/${file.replace(/^[./]+/, "").toLowerCase()}`;
    const match = shortestFirst.find((path) => `/${path}`.endsWith(tail));
    return match ? byLowerPath.get(match)! : null;
  };
}
