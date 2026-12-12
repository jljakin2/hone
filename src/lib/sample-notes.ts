// Hard-coded sample for the shell options (HON-1). No database, no sign-in.

export type NoteKind = "idea" | "question" | "quote" | "story" | "experiment";

export type SampleNote = {
  id: string;
  title: string;
  kind: NoteKind;
  source?: string;
  /** ISO date, for the machine-readable `<time>`. */
  date: string;
  /** The same date as shown, fixed so server and browser render alike. */
  dateLabel: string;
  body: string;
  tags: string[];
};

export type SampleMember = {
  name: string;
  initials: string;
};

export const sampleWorkspace: { name: string; members: SampleMember[] } = {
  name: "Sample workspace",
  members: [{ name: "You", initials: "Y" }],
};

export const sampleNotes: SampleNote[] = [
  {
    id: "writing-shows-thinking",
    title: "Writing shows me what I actually think",
    kind: "idea",
    date: "2026-12-11",
    dateLabel: "11 Dec 2026",
    body: "Sample note. Until it is written down, an opinion feels finished. On the page the gaps show.",
    tags: ["writing", "thinking"],
  },
  {
    id: "why-drafts-stall",
    title: "Why do my drafts stall after the first paragraph?",
    kind: "question",
    date: "2026-12-10",
    dateLabel: "10 Dec 2026",
    body: "Sample note. Is it the claim that is unclear, or the order of the points?",
    tags: ["writing"],
  },
  {
    id: "notes-are-for-later",
    title: "A note is a letter to a later self",
    kind: "quote",
    source: "Sample source: a talk on keeping notes",
    date: "2026-12-09",
    dateLabel: "9 Dec 2026",
    body: "Sample note. Written so it still makes sense when the context is gone.",
    tags: ["notes"],
  },
  {
    id: "train-notebook",
    title: "The notebook on the train",
    kind: "story",
    date: "2026-12-08",
    dateLabel: "8 Dec 2026",
    body: "Sample note. Two stops of writing by hand produced the outline a week at a desk did not.",
    tags: ["paper", "writing"],
  },
  {
    id: "one-point-a-day",
    title: "Write one point a day for a week",
    kind: "experiment",
    date: "2026-12-07",
    dateLabel: "7 Dec 2026",
    body: "Sample note. One point from the outline each morning, nothing else, then compare with a piece written in one sitting.",
    tags: ["habits"],
  },
];
