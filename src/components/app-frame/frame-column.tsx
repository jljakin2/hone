"use client";

import { usePathname } from "next/navigation";

import { frameColumnClass, fullColumnClass, roomyColumnClass, wideColumnClass } from "@/components/app-frame/frame-skeleton";

/**
 * Pages with side columns on a wide screen: an open note, and every page of a
 * piece, so the step bar and the claim sit in one place on all four steps. And
 * the inbox, whose pile is a wall of cards three across, and the essays, whose
 * board has a column for each step.
 */
export function isWidePath(pathname: string): boolean {
  return pathname === "/inbox" || pathname === "/essays" || pathname.startsWith("/notes/") || pathname.startsWith("/pieces/");
}

/**
 * The column the page sits in. Its width comes from the address, not from
 * what is in the page: the router keeps pages the writer has left in the
 * document, hidden, and they must not widen the one they are on.
 */
export function FrameColumn({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // The map runs to every edge.
  if (pathname === "/graph") return <div className={fullColumnClass}>{children}</div>;
  // The tags run in as many columns as fit, and a tag's own page starts where they do.
  if (pathname === "/tags" || pathname.startsWith("/tags/")) return <div className={roomyColumnClass}>{children}</div>;
  return <div className={isWidePath(pathname) ? wideColumnClass : frameColumnClass}>{children}</div>;
}
