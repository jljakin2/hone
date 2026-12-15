import { notFound } from "next/navigation";
import { cache } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { isUuid } from "@/lib/notes/note-input";
import { getPiece, listPieces } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";

import { ClaimField } from "./claim-field";
import { GatheredNotes } from "./gathered-notes";
import { IdeasList } from "./ideas-list";
import { OpenNote } from "./open-note";
import { PieceList } from "./piece-list";
import { StepBar } from "./step-bar";

// The data-reading parts of the piece screens. Each page wraps one in Suspense.

export async function Pieces() {
  const supabase = await createClient();
  return <PieceList pieces={await listPieces(supabase)} />;
}

// The header and the step read the same piece once per request.
const readPiece = cache(async (id: string) => getPiece(await createClient(), id));

async function pieceFrom(params: Promise<{ id: string }>) {
  const raw = (await params).id;
  if (!isUuid(raw)) notFound();
  const piece = await readPiece(raw.toLowerCase());
  if (!piece) notFound();
  return piece;
}

/** The step bar with the claim under it, pinned to the top on every step. */
export async function PieceHeader({ params }: { params: Promise<{ id: string }> }) {
  const piece = await pieceFrom(params);

  return (
    <PinnedHeader>
      <StepBar current="Ideas" />
      {/* A piece with no claim yet asks for a first guess. */}
      <ClaimField key={piece.id} pieceId={piece.id} claim={piece.claim} autoFocus={!piece.claim} />
    </PinnedHeader>
  );
}

function PinnedHeader({ children }: { children: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-10 -mx-4 -mt-6 flex flex-col gap-3 border-b bg-background px-4 pt-4 pb-3 md:-mx-6 md:px-6">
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
