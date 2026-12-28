import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// As many to a row as there is room for at a width words read well in; one on a phone.
export const cardsClass = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-step-4";

/** The cards' place while they load. */
export function CardsSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("pt-step-2", className)}>
      <div className="mb-step-4 flex h-11 items-end border-b pb-step-3">
        <div className="h-3.5 w-20 rounded-md bg-muted" />
      </div>
      <div className={cardsClass}>
        {Array.from({ length: 8 }, (_, card) => (
          <Skeleton key={card} className="h-44" />
        ))}
      </div>
    </div>
  );
}
