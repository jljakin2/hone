export const steps = ["Ideas", "Gather", "Arrange", "Write"] as const;

export type Step = (typeof steps)[number];

// Where each step lives under the piece.
export const stepPaths: Record<Step, string> = { Ideas: "", Gather: "/gather", Arrange: "/arrange", Write: "/write" };

export function stepHref(pieceId: string, step: Step): string {
  return `/pieces/${pieceId}${stepPaths[step]}`;
}

type Progress = { noteCount: number; cardCount: number; paragraphCount: number };

/** The furthest step a piece has anything in, which is where the writer left off. */
export function stepOf({ noteCount, cardCount, paragraphCount }: Progress): Step {
  if (paragraphCount) return "Write";
  if (cardCount) return "Arrange";
  if (noteCount) return "Gather";
  return "Ideas";
}
