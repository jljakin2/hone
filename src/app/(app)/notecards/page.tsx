import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import { Notecards } from "@/components/notes/screens";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Notecards · Hone" };

export default function NotecardsPage({ searchParams }: PageProps<"/notecards">) {
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold tracking-tight">Notecards</h1>
        <Link href="/notes/new" className={buttonVariants({ size: "sm" })}>
          New note
        </Link>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <Notecards searchParams={searchParams} />
      </Suspense>
    </>
  );
}
