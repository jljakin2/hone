import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// As many to a row as there is room for at a width words read well in; one on a phone. Whole pixels, and rows of one height: see globals.css. Its parent is the container it measures.
export const cardsClass = "card-grid";

// For a few cards in a page's own column: three fill it from edge to edge. Its parent is the container it measures.
export const fewCardsClass = "grid gap-step-4 @2xl:grid-cols-2 @4xl:grid-cols-3";

/** A card kept at one height: room for two lines of title, four of words, its source, its tags and one line more. */
export const heldCardClass = "h-64";

/** The place of a few cards of one height while they load. */
export function HeldCardsSkeleton({ cards }: { cards: number }) {
  return (
    <div aria-hidden="true" className="@container pt-step-2">
      <div className={fewCardsClass}>
        {Array.from({ length: cards }, (_, card) => (
          <Skeleton key={card} className={heldCardClass} />
        ))}
      </div>
    </div>
  );
}

/** The cards' place while they load. */
export function CardsSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("@container pt-step-2", className)}>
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
