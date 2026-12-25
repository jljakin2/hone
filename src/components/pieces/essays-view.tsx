"use client";

import { PlusIcon, SearchXIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { BarAction, type ListChoice, ListControls, type ListQuery, ListViews } from "@/components/shell/list-controls";
import { ListEmpty } from "@/components/shell/list-empty";
import { Count, Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import type { FinishedEssay } from "@/lib/notes/queries";
import type { PieceSummary } from "@/lib/pieces/queries";
import { type EssaysView, essaysViewCookie, viewFrom } from "@/lib/pieces/view";

import { PieceBoard } from "./piece-board";
import { NoEssays, PieceList } from "./piece-list";

const views: ListChoice = {
  key: "view",
  label: "View",
  choices: [
    { value: "list", label: "List" },
    { value: "board", label: "Board" },
  ],
};

// A year, so the choice outlasts the session.
function remember(view: EssaysView) {
  document.cookie = `${essaysViewCookie}=${view}; path=/; max-age=31536000; samesite=lax`;
}

/** The one action of the essays' page, in its bar. */
export function StartEssay() {
  return <BarAction label="New essay" icon={<PlusIcon aria-hidden="true" />} nativeButton={false} render={<Link href="/pieces/new" />} />;
}

/**
 * The essays as a list or a board, under their bar. The server reads the
 * writer's last choice from a cookie, so the page arrives already showing it.
 * Search narrows them as it is typed.
 */
export function EssaysViews({
  pieces,
  finished,
  initial,
  now,
}: {
  pieces: PieceSummary[];
  finished: FinishedEssay[];
  initial: EssaysView;
  /** The moment the dates are told from. */
  now: number;
}) {
  const [query, setQuery] = useState<ListQuery>({ view: initial === "board" ? "board" : undefined });
  const change = (next: ListQuery) => {
    if (next.view !== query.view) remember(viewFrom(next.view));
    setQuery(next);
  };

  const all = pieces.length + finished.length;
  const words = query.q?.toLowerCase().split(/\s+/) ?? [];
  const matches = (title: string) => words.every((word) => title.toLowerCase().includes(word));
  const shownPieces = pieces.filter((piece) => matches(piece.claim));
  const shownFinished = finished.filter((essay) => matches(essay.title));
  const shown = shownPieces.length + shownFinished.length;

  return (
    <Page
      type="list"
      title="Atomic Essays"
      count={<Count shown={shown} all={all} />}
      views={all > 0 && <ListViews path="/essays" query={query} views={views} onChange={change} />}
      list={
        <ListControls path="/essays" query={query} search="Search atomic essays" views={views} onChange={change}>
          <StartEssay />
        </ListControls>
      }
    >
      {!all ? (
        <NoEssays />
      ) : !shown ? (
        <ListEmpty
          icon={<SearchXIcon />}
          title={`Nothing matches “${query.q}”`}
          action={
            <Button type="button" variant="outline" onClick={() => change({ ...query, q: undefined })}>
              Clear search
            </Button>
          }
        />
      ) : query.view === "board" ? (
        <PieceBoard pieces={shownPieces} finished={shownFinished} />
      ) : (
        <PieceList pieces={shownPieces} finished={shownFinished} now={now} />
      )}
    </Page>
  );
}
