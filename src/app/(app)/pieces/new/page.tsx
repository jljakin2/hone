import type { Metadata } from "next";

import { NewPieceForm } from "@/components/pieces/new-piece-form";

export const metadata: Metadata = { title: "Start an atomic essay · Hone" };

export default function NewPiecePage() {
  return (
    // Where the claim will stay once the piece has begun.
    <div className="flex w-full max-w-2xl flex-col gap-6">
      <h1 className="text-xl font-semibold tracking-tight text-balance">Start an atomic essay</h1>
      <NewPieceForm />
    </div>
  );
}
