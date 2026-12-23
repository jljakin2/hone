"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { FinishedEssay } from "@/lib/notes/queries";
import type { PieceSummary } from "@/lib/pieces/queries";
import { type EssaysView, essaysViewCookie } from "@/lib/pieces/view";

import { PieceBoard } from "./piece-board";
import { PieceList } from "./piece-list";

const views: { value: EssaysView; label: string }[] = [
  { value: "list", label: "List" },
  { value: "board", label: "Board" },
];

// A year, so the choice outlasts the session.
function remember(view: EssaysView) {
  document.cookie = `${essaysViewCookie}=${view}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * The essays as a list or a board. The server reads the writer's last choice
 * from a cookie, so the page arrives already showing it.
 */
export function EssaysViews({
  pieces,
  finished,
  initial,
}: {
  pieces: PieceSummary[];
  finished: FinishedEssay[];
  initial: EssaysView;
}) {
  const [view, setView] = useState(initial);

  if (!pieces.length && !finished.length) return <PieceList pieces={pieces} finished={finished} />;

  const choose = (next: EssaysView) => {
    setView(next);
    remember(next);
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Show atomic essays as" className="flex gap-0.5 self-end rounded-lg bg-muted p-0.5">
        {views.map(({ value, label }) => (
          <Button
            key={value}
            variant="segment"
            size="sm"
            aria-pressed={view === value}
            onClick={() => choose(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      {view === "board" ? <PieceBoard pieces={pieces} finished={finished} /> : <PieceList pieces={pieces} finished={finished} />}
    </div>
  );
}
