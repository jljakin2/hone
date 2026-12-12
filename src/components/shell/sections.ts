import { InboxIcon, NotebookTextIcon, PenLineIcon, type LucideIcon } from "lucide-react";

export type Section = {
  id: "inbox" | "notes" | "pieces";
  label: string;
  icon: LucideIcon;
};

// The smallest set docs/product.md supports: the Inbox ("Collecting"), Notes,
// and Pieces ("Writing a piece"; "piece" until the owner picks the word users see).
export const sections: Section[] = [
  { id: "inbox", label: "Inbox", icon: InboxIcon },
  { id: "notes", label: "Notes", icon: NotebookTextIcon },
  { id: "pieces", label: "Pieces", icon: PenLineIcon },
];

/** The section the sample opens on. The others have no screens yet. */
export const currentSection: Section["id"] = "notes";
