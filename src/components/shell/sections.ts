import { InboxIcon, NotebookTextIcon, PenLineIcon, type LucideIcon } from "lucide-react";

export type Section = {
  id: "inbox" | "notecards" | "essays";
  label: string;
  icon: LucideIcon;
};

export const sections: Section[] = [
  { id: "inbox", label: "Inbox", icon: InboxIcon },
  { id: "notecards", label: "Notecards", icon: NotebookTextIcon },
  { id: "essays", label: "Essays", icon: PenLineIcon },
];

/** The section the sample opens on. The others have no screens yet. */
export const currentSection: Section["id"] = "notecards";
