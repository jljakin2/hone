import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import { Pieces } from "@/components/pieces/screens";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Atomic Essays · Hone" };

export default function EssaysPage() {
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold tracking-tight">Atomic Essays</h1>
        <Link href="/pieces/new" className={buttonVariants({ size: "sm" })}>
          Start an atomic essay
        </Link>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <Pieces />
      </Suspense>
    </>
  );
}
