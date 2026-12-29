// The kinds come from docs/product.md, and "atomic essay" from the owner's
// vault (decision 0039). A kind is for finding a note later, not a stage it
// moves through.
export const primitiveKinds = ["idea", "question", "quote", "story", "experiment"] as const;

/** The kinds the writer picks from. */
export const kinds = [...primitiveKinds, "atomic_essay"] as const;

/** A source is a kind too, but a note becomes one only by coming from a vault's Source folder. */
export type Kind = (typeof kinds)[number] | "source";

export const kindLabels: Record<Kind, string> = {
  idea: "Idea",
  question: "Question",
  quote: "Quote",
  story: "Story",
  experiment: "Experiment",
  atomic_essay: "Atomic essay",
  source: "Source",
};

export const kindPlurals: Record<Kind, string> = {
  idea: "Ideas",
  question: "Questions",
  quote: "Quotes",
  story: "Stories",
  experiment: "Experiments",
  atomic_essay: "Atomic essays",
  source: "Sources",
};

export function isKind(value: unknown): value is Kind {
  return value === "source" || (typeof value === "string" && (kinds as readonly string[]).includes(value));
}

export type Thing = "primitive" | "source" | "atomic essay" | "capture";

/** What the app calls a note, which the code stores as one thing: every kind but two is a primitive. */
export function thingOf(kind: Kind | null, inInbox = false): Thing {
  if (inInbox) return "capture";
  if (kind === "source") return "source";
  return kind === "atomic_essay" ? "atomic essay" : "primitive";
}

/** What a gathered note is: "Primitive · Quote", or just "Source" or "Atomic essay". */
export function noteLine(kind: Kind | null) {
  if (!kind) return "Primitive";
  return thingOf(kind) === "primitive" ? `Primitive · ${kindLabels[kind]}` : kindLabels[kind];
}

export const capital = (word: string) => word[0].toUpperCase() + word.slice(1);

export const sourceTypes = ["article", "book", "course", "podcast", "video"] as const;

export type SourceType = (typeof sourceTypes)[number];

export const sourceTypeLabels: Record<SourceType, { one: string; many: string }> = {
  article: { one: "Article", many: "Articles" },
  book: { one: "Book", many: "Books" },
  course: { one: "Course", many: "Courses" },
  podcast: { one: "Podcast", many: "Podcasts" },
  video: { one: "Video", many: "Videos" },
};

export function isSourceType(value: unknown): value is SourceType {
  return typeof value === "string" && (sourceTypes as readonly string[]).includes(value);
}

/** The kind and source type of a note as read, leaving out what it has none of. */
export function kindsOf(row: { kind?: string | null; source_type?: string | null }): { kind?: Kind; sourceType?: SourceType } {
  return { ...(isKind(row.kind) && { kind: row.kind }), ...(isSourceType(row.source_type) && { sourceType: row.source_type }) };
}
