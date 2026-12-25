import { ChevronDownIcon } from "lucide-react";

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
  filters = [],
  sort = false,
  views = false,
  children,
}: {
  search?: boolean;
  /** The filters' names, as their triggers show them. */
  filters?: string[];
  sort?: boolean;
  /** Whether the page has views, which a phone keeps in the same menu as the filters. */
  views?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <>
      {filters.length > 0 && (
        <div aria-hidden="true" className="invisible ms-step-2 flex shrink-0 items-center gap-step-1 max-md:hidden">
          {filters.map((filter) => (
            <Button key={filter} variant="bar" size="bar" tabIndex={-1}>
              {filter}
              <ChevronDownIcon className="size-4" />
            </Button>
          ))}
        </div>
      )}
      <BarStatus />
      <div className="flex shrink-0 items-center gap-step-1">
        {search && <div aria-hidden="true" className="h-control w-36 rounded-md bg-muted/60 max-md:hidden" />}
        {search && <div aria-hidden="true" className="size-touch md:hidden" />}
        {sort && <div aria-hidden="true" className="size-control max-md:hidden" />}
        {children}
        {(filters.length > 0 || sort || views) && <div aria-hidden="true" className="size-touch md:hidden" />}
      </div>
    </>
  );
}
