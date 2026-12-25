"use client";

import { useUndoKey } from "@/components/tags/undo";
import { Toaster, ToastStack } from "@/components/ui/toast";

/**
 * Around the Tags page and a tag's own page, so the toast that offers an undo
 * outlives the move from one to the other, and sits at the foot of the page
 * it is about rather than in a far corner of a wide screen.
 */
export function TagsFrame({ children }: { children: React.ReactNode }) {
  useUndoKey();
  return (
    <Toaster>
      <div className="flex w-full flex-1 flex-col gap-6">
        {children}
        {/* Under the middle of the page, where the list is centred. */}
        <ToastStack className="self-center" />
      </div>
    </Toaster>
  );
}
