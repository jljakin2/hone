// The kinds come from docs/product.md. A kind is for finding a note later,
// not a stage it moves through.
export const kinds = ["idea", "question", "quote", "story", "experiment"] as const;

export type Kind = (typeof kinds)[number];

export const kindLabels: Record<Kind, string> = {
  idea: "Idea",
  question: "Question",
  quote: "Quote",
  story: "Story",
  experiment: "Experiment",
};

export function isKind(value: unknown): value is Kind {
  return typeof value === "string" && (kinds as readonly string[]).includes(value);
}
