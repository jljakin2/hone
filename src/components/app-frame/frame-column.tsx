"use client";

import { usePathname } from "next/navigation";

import { frameColumnClass, fullColumnClass, wideColumnClass } from "@/components/app-frame/frame-skeleton";
import { NoteFrame } from "@/components/notes/note-frame";

/**
 * Pages with side columns on a wide screen: every page of a
 * piece, so the step bar and the claim sit in one place on all four steps. And
 * the inbox, whose pile is a wall of cards three across, and the essays, whose
 * board has a column for each step.
 */
export function isWidePath(pathname: string): boolean {
  return pathname === "/inbox" || pathname === "/essays" || pathname.startsWith("/pieces/");
}

/**
 * The column the page sits in. Its width comes from the address, not from
 * what is in the page: the router keeps pages the writer has left in the
 * document, hidden, and they must not widen the one they are on.
 */
export function FrameColumn({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // The map runs to every edge. So does a note's page, which sets its own column in the middle of it.
  if (pathname === "/graph" || pathname.startsWith("/notes/")) return <div className={fullColumnClass}>{children}</div>;
  return <div className={isWidePath(pathname) ? wideColumnClass : frameColumnClass}>{children}</div>;
}

/**
 * The page's column while the writer's session is read: for a note the note's
 * own frame, where the note will be, and for every other page the list's.
 */
export function PageSkeletonByPath({ list }: { list: React.ReactNode }) {
  const pathname = usePathname();
  if (!pathname.startsWith("/notes/")) return list;
  return (
    <div className={fullColumnClass}>
      <NoteFrame />
    </div>
  );
}
