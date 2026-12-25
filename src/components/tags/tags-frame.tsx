"use client";

import { cn } from "cn";
import { usePathname } from "next/navigation";

import { useUndoKey } from "@/components/tags/undo";
import { Toaster, ToastStack } from "@/components/ui/toast";

/**
 * Around the Tags page and a tag's own page, so the toast that offers an undo
 * outlives the move from one to the other, and sits at the foot of the page
 * it is about rather than in a far corner of a wide screen.
 */
export function TagsFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useUndoKey();
  const list = pathname === "/tags";
  return (
    <Toaster>
      <div className="flex w-full flex-1 flex-col gap-6">
        {children}
        {/* Under the middle of the list, which is centred; at the start of a tag's own page. */}
        <ToastStack className={cn(list && "self-center")} />
      </div>
    </Toaster>
  );
}
