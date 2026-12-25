"use client";

import { cn } from "cn";
import { usePathname } from "next/navigation";

import { useUndoKey } from "@/components/tags/undo";
import { Toaster, ToastStack } from "@/components/ui/toast";

/**
 * Around the Tags page and a tag's own page, so the toast that offers an undo
 * outlives the move from one to the other, and sits at the foot of the list
 * it is about rather than in a far corner of a wide screen.
 */
export function TagsFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useUndoKey();
  const list = pathname === "/tags";
  return (
    <Toaster>
      {/* The page's column, as wide as every other page's; on a wide screen the list has three columns' room. */}
      <div className={cn("flex w-full flex-1 flex-col", list && "mx-auto max-w-180 min-[1600px]:max-w-240")}>
        {/* One column of tags is no wider than a name and its count need. */}
        <div className={cn("flex flex-1 flex-col gap-6", list && "max-w-140 min-[1600px]:max-w-none")}>
          {children}
          <ToastStack />
        </div>
      </div>
    </Toaster>
  );
}
