// The kinds come from docs/product.md, and "atomic essay" from the owner's
// vault (decision 0039). A kind is for finding a note later, not a stage it
// moves through. These are the ones the writer picks from.
export const kinds = ["idea", "question", "quote", "story", "experiment", "atomic_essay"] as const;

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
