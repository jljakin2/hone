import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Workspace } from "@/components/workspace/workspace";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Hone" };

export default function Home() {
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <Suspense fallback={<WorkspaceSkeleton />}>
        <Workspace />
      </Suspense>
      <Separator />
      <Link href="/shell" className={cn(buttonVariants({ variant: "link" }), "self-start px-0")}>
        Compare the app shell options
      </Link>
    </div>
  );
}

function WorkspaceSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      <Skeleton className="h-4 w-20" />
      <Skeleton className="h-8 w-48" />
    </div>
  );
}
