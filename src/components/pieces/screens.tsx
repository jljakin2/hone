import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { Crumb } from "@/components/shell/crumb";
import { RowsSkeleton } from "@/components/shell/row";
import { Skeleton } from "@/components/ui/skeleton";
import { isUuid } from "@/lib/notes/note-input";
import { columnsCookie, hiddenFrom } from "@/lib/list-columns";
import { getLinksFrom, listFinishedEssays, listTags } from "@/lib/notes/queries";
import { nearMax } from "@/lib/notes/stones";
import {
  getPiece,
  getPieceStep,
  listPieceSources,
  listTaggedNotes,
  listPieces,
  listTagCounts,
} from "@/lib/pieces/queries";
import { groupBySource } from "@/lib/pieces/sources";
import type { Step } from "@/lib/pieces/step";
import { essaysViewCookie, viewFrom } from "@/lib/pieces/view";
import { createClient } from "@/lib/supabase/server";
import { visitTime } from "@/lib/visit";
import { tabTitle } from "@/lib/tab-title";

import { ClaimField, ClaimSkeleton } from "./claim-field";
import { EssayActions, EssaySteps } from "./essay-bar";
import { EssaysViews } from "./essays-view";
import { Gather } from "./gather";
import { IdeasList } from "./ideas-list";

// The data-reading parts of the piece screens. Each page wraps one in Suspense.

export async function Pieces() {
  const supabase = await createClient();
  const [pieces, finished, tags, cookieStore] = await Promise.all([listPieces(supabase), listFinishedEssays(supabase), listTags(supabase), cookies()]);
  const now = await visitTime();
  return (
    <EssaysViews
      pieces={pieces}
      finished={finished}
      initial={viewFrom(cookieStore.get(essaysViewCookie)?.value)}
      tags={tags}
      hidden={hiddenFrom(cookieStore.get(columnsCookie("essays"))?.value)}
      now={now}
    />
  );
}

// The header and the step read the same piece once per request.
const readPiece = cache(async (id: string) => getPiece(await createClient(), id));

export async function pieceFrom(params: Promise<{ id: string }>) {
  const raw = (await params).id;
  if (!isUuid(raw)) notFound();
  const piece = await readPiece(raw.toLowerCase());
  if (!piece) notFound();
  return piece;
}

/** The tab's title on a step of a piece: its claim, then the step. */
export function pieceTitle(step: Step) {
  return async ({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> => {
    const piece = await pieceFrom(params);
    return { title: tabTitle(piece.claim || "No claim yet", step) };
  };
}

/** The bar's title on every step of a piece: the essays' list, as the way back, then the claim as it is typed. A phone's bar holds the steps in its place. */
export async function PieceCrumb({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const piece = await pieceFrom(params);
  return (
    <Crumb
      href="/essays"
      title={piece.claim}
      untitled="No claim yet"
      icon="atomic essay"
      follow='textarea[name="claim"]'
      cut="end"
    >
      Atomic Essays
    </Crumb>
  );
}

/** The four steps in the bar, with the one the essay has reached marked. */
export async function PieceSteps({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const piece = await pieceFrom(params);
  const reached = await getPieceStep(await createClient(), piece.id);
  return <EssaySteps pieceId={piece.id} reached={reached ?? undefined} />;
}

/** The bar's right end: the step's one action, and the menu with the rest. */
export async function PieceActions({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const piece = await pieceFrom(params);
  const { groups, unsourced } = groupBySource(
    await listPieceSources(await createClient(), piece.id),
  );
  return (
    <EssayActions
      key={piece.id}
      pieceId={piece.id}
      done={piece.doneAt !== null}
      brainDump={piece.brainDump}
      groups={groups}
      unsourced={unsourced}
    />
  );
}

export async function IdeasStep({ params }: { params: Promise<{ id: string }> }) {
  const piece = await pieceFrom(params);

  return (
    <>
      {/* A piece with no claim yet asks for a first guess. */}
      <ClaimField
        key={piece.id}
        pieceId={piece.id}
        claim={piece.claim}
        autoFocus={!piece.claim}
      />
      <IdeasList
        key={`ideas:${piece.id}`}
        pieceId={piece.id}
        ideas={piece.ideas}
        // With a claim and no ideas yet, the next thing to write is an idea.
        autoFocus={Boolean(piece.claim) && !piece.ideas.length}
      />
    </>
  );
}

export function IdeasSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-step-5">
      <ClaimSkeleton />
      <div className="flex flex-col">
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex h-touch items-center md:h-row">
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The tags ticked in the address, as ids, each once. */
function tickedTags(raw: string | string[] | undefined): string[] {
  const values = raw === undefined ? [] : [raw].flat();
  return [...new Set(values.filter(isUuid).map((id) => id.toLowerCase()))];
}

export async function GatherStep({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const piece = await pieceFrom(params);
  const ticked = tickedTags((await searchParams).tag);

  const supabase = await createClient();
  // The stones start from what was gathered last.
  const latestFirst = [...piece.notes].reverse();
  const [tags, tagged, farLinks, sourced] = await Promise.all([
    listTagCounts(supabase),
    listTaggedNotes(supabase),
    getLinksFrom(
      supabase,
      latestFirst.slice(0, nearMax).map((note) => note.id),
    ),
    listPieceSources(supabase, piece.id),
  ]);
  return (
    <Gather
      key={piece.id}
      pieceId={piece.id}
      ideas={piece.ideas}
      tags={tags}
      // A tag that is gone, or not the writer's, is simply not ticked.
      ticked={ticked.filter((id) => tags.some((tag) => tag.id === id))}
      tagged={tagged}
      gathered={piece.notes}
      sources={Object.fromEntries(
        sourced.flatMap((note) =>
          note.source ? [[note.id, note.source]] : [],
        ),
      )}
      centre={{ id: piece.id, title: piece.claim || "No claim yet" }}
      farLinks={farLinks}
    />
  );
}

/** The gather step's place while it loads: the rows it will hold, held still. */
export function GatherSkeleton() {
  return <RowsSkeleton rows={10} heading />;
}
