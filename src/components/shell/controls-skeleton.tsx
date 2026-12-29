import { SlidersHorizontalIcon } from "lucide-react";

import { BarStatus } from "@/components/shell/bar-status";
import { Button } from "@/components/ui/button";

/**
 * The room a list's controls take in the bar, held while they load: the same
 * parts at the same sizes, unseen, so nothing in the bar moves when the real
 * ones arrive. `children` is the page's primary action, which needs no data
 * and is there from the start.
 */
export function ControlsSkeleton({
  search = true,
  display = false,
  children,
}: {
  search?: boolean;
  /** Whether the page has the Display menu. `phone` where only a phone does, for the views it keeps there. */
  display?: boolean | "phone";
  children?: React.ReactNode;
}) {
  return (
    <>
      <BarStatus />
      <div className="order-2 flex shrink-0 items-center gap-step-1">
        {search && <div aria-hidden="true" className="h-control w-36 rounded-md bg-muted/60 max-md:hidden" />}
        {search && <div aria-hidden="true" className="size-touch md:hidden" />}
        {display && (
          <Button variant="bar" size="bar-panel" disabled aria-hidden="true" className={display === "phone" ? "md:hidden" : undefined}>
            <SlidersHorizontalIcon strokeWidth={1.5} />
            <span className="max-md:hidden @max-[46rem]/bar:hidden">Display</span>
          </Button>
        )}
        {children}
      </div>
    </>
  );
}
