import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { signOut } from "@/app/auth/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Workspace } from "@/components/workspace/workspace";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Hone" };

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex h-12 items-center justify-between border-b px-4">
        <span className="text-sm font-semibold tracking-tight">Hone</span>
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="sm">
            Sign out
          </Button>
        </form>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
        <Suspense fallback={<WorkspaceSkeleton />}>
          <Workspace />
        </Suspense>
        <Separator />
        <Link href="/shell" className={cn(buttonVariants({ variant: "link" }), "self-start px-0")}>
          Compare the app shell options
        </Link>
      </main>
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
