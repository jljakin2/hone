import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { Crumb } from "@/components/shell/crumb";
import { Skeleton } from "@/components/ui/skeleton";
import { isUuid } from "@/lib/notes/note-input";
import { getLinksFrom, listFinishedEssays } from "@/lib/notes/queries";
import { nearMax } from "@/lib/notes/stones";
import { getPiece, listPieceSources, listTaggedNotes, listPieces, listTagCounts } from "@/lib/pieces/queries";
import { groupBySource } from "@/lib/pieces/sources";
import type { Step } from "@/lib/pieces/step";
import { essaysViewCookie, viewFrom } from "@/lib/pieces/view";
import { createClient } from "@/lib/supabase/server";
import { visitTime } from "@/lib/visit";
import { tabTitle } from "@/lib/tab-title";

import { BrainDump } from "./brain-dump";
import { ClaimField } from "./claim-field";
import { EssaysViews } from "./essays-view";
import { Gather } from "./gather";
import { GatheredNotes } from "./gathered-notes";
import { IdeasList } from "./ideas-list";
import { OpenNote } from "./open-note";
import { PieceDone } from "./piece-done";
import { PieceSources } from "./piece-sources";
import { PieceSteps } from "./step-bar";

// The data-reading parts of the piece screens. Each page wraps one in Suspense.

export async function Pieces() {
  const supabase = await createClient();
  const [pieces, finished, cookieStore] = await Promise.all([listPieces(supabase), listFinishedEssays(supabase), cookies()]);
  const now = await visitTime();
  return (
    <EssaysViews
      pieces={pieces}
      finished={finished}
      initial={viewFrom(cookieStore.get(essaysViewCookie)?.value)}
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

/** The bar's title on every step of a piece: the essays' list, as the way back, then the claim as it is typed. */
export async function PieceCrumb({ params }: { params: Promise<{ id: string }> }) {
  const piece = await pieceFrom(params);
  return (
    <Crumb href="/essays" title={piece.claim} untitled="No claim yet" follow='[data-pinned-header] textarea[name="claim"]'>
      Atomic Essays
    </Crumb>
  );
}

/** The step bar with the claim under it, pinned to the top on every step. */
export async function PieceHeader({ params }: { params: Promise<{ id: string }> }) {
  const piece = await pieceFrom(params);
  const { groups, unsourced } = groupBySource(await listPieceSources(await createClient(), piece.id));

  return (
    <PinnedHeader>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <PieceSteps pieceId={piece.id} />
        <div className="flex items-center gap-1">
          <BrainDump key={piece.id} pieceId={piece.id} text={piece.brainDump} />
          <PieceSources pieceId={piece.id} groups={groups} unsourced={unsourced} />
          <PieceDone key={piece.id} pieceId={piece.id} done={piece.doneAt !== null} />
        </div>
      </div>
      {/* A piece with no claim yet asks for a first guess. */}
      <ClaimField key={piece.id} pieceId={piece.id} claim={piece.claim} autoFocus={!piece.claim} />
    </PinnedHeader>
  );
}

function PinnedHeader({ children }: { children: React.ReactNode }) {
  return (
    <header data-pinned-header className="sticky top-bar z-10 -mx-4 -mt-6 flex flex-col gap-3 border-b bg-background px-4 pt-4 pb-3 md:-mx-6 md:px-6">
      {children}
    </header>
  );
}

export function PieceHeaderSkeleton() {
  return (
    <PinnedHeader>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-5 w-72" />
        <Skeleton className="h-3 w-12" />
        <Skeleton className="h-7 w-2/3" />
      </div>
    </PinnedHeader>
  );
}

export async function IdeasStep({ params }: { params: Promise<{ id: string }> }) {
  const piece = await pieceFrom(params);

  return (
    <div className="flex flex-col gap-10">
      <IdeasList
        key={piece.id}
        pieceId={piece.id}
        ideas={piece.ideas}
        // With a claim and no ideas yet, the next thing to write is an idea.
        autoFocus={Boolean(piece.claim) && !piece.ideas.length}
      />
      <div className="flex flex-col gap-4 border-t pt-6">
        <GatheredNotes pieceId={piece.id} notes={piece.notes} />
        <OpenNote pieceId={piece.id} />
      </div>
    </div>
  );
}

export function IdeasSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      <Skeleton className="h-4 w-12" />
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-8 w-full" />
      ))}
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
  const [tags, tagged, farLinks] = await Promise.all([
    listTagCounts(supabase),
    listTaggedNotes(supabase),
    getLinksFrom(
      supabase,
      latestFirst.slice(0, nearMax).map((note) => note.id),
    ),
  ]);
  return (
    <Gather
      key={piece.id}
      pieceId={piece.id}
      tags={tags}
      // A tag that is gone, or not the writer's, is simply not ticked.
      ticked={ticked.filter((id) => tags.some((tag) => tag.id === id))}
      tagged={tagged}
      gathered={piece.notes}
      centre={{ id: piece.id, title: piece.claim || "No claim yet" }}
      farLinks={farLinks}
    />
  );
}

export function GatherSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-1 gap-10 lg:grid-cols-[12rem_minmax(0,1fr)] xl:grid-cols-[12rem_minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-12" />
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-7 w-full" />
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full" />
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-9 w-full" />
        ))}
      </div>
      <Skeleton className="hidden aspect-square w-full xl:block" />
    </div>
  );
}
