import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import { Pieces } from "@/components/pieces/screens";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Essays · Hone" };

export default function EssaysPage() {
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold tracking-tight">Essays</h1>
        <Link href="/pieces/new" className={buttonVariants({ size: "sm" })}>
          Start a piece
        </Link>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <Pieces />
      </Suspense>
    </>
  );
}
