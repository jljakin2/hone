import type { Kind, SourceType } from "@/lib/notes/kinds";

// Which shelf a vault's file sits on, from its top folder and the one inside
// it (decision 0039). Folder names match whatever numbers and emoji lead them,
// in any case: "3. 🧱 Primitives" is "primitives".

export type Shelf =
  | { name: "tag" }
  | { name: "template" }
  /** `group` is the working folder inside the inbox, if there is one. */
  | { name: "inbox"; group: string | null }
  | { name: "source"; type: SourceType | null }
  | { name: "note"; kind: Kind };

const primitiveKinds: Record<string, Kind> = {
  experiments: "experiment",
  ideas: "idea",
  questions: "question",
  quotes: "quote",
  stories: "story",
};

const typesByFolder: Record<string, SourceType> = {
  articles: "article",
  books: "book",
  courses: "course",
  podcasts: "podcast",
  videos: "video",
};

/** A folder's name without the numbers, emoji and spaces before its first letter. */
const plainName = (folder: string) => folder.replace(/^[^\p{L}]+/u, "").trim();

/** Null for a file at the top of the vault, or in a folder Hone does not know. */
export function shelfOf(path: string): Shelf | null {
  const [top, inside, ...rest] = path.split("/");
  if (inside === undefined) return null;
  // The folder inside the top one; a file directly in the top one has none.
  const folder = rest.length ? inside : null;
  const inFolder = folder === null ? "" : plainName(folder).toLowerCase();
  switch (plainName(top).toLowerCase()) {
    case "tags":
      return { name: "tag" };
    case "templates":
      return { name: "template" };
    case "inbox":
      return { name: "inbox", group: folder === null ? null : plainName(folder) || folder };
    case "source":
    case "sources":
      return { name: "source", type: typesByFolder[inFolder] ?? null };
    case "primitives":
      return { name: "note", kind: primitiveKinds[inFolder] ?? "idea" };
    case "atomic essays":
      return { name: "note", kind: "atomic_essay" };
    default:
      return null;
  }
}
