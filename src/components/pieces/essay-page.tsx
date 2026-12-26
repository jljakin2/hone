import { cn } from "@/lib/utils";

/**
 * An essay's page: one centred column at the reading measure, on Ideas and on
 * Write, so the claim at its head is in one place on both. While a panel is
 * open at the page's right edge, the column makes room for it.
 */
export function EssayPage({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-page-body="document"
      className="@container/essay flex w-full flex-1 flex-col"
    >
      <div
        className={cn(
          "essay-column mx-auto flex w-full flex-1 flex-col pb-24 text-reading motion-safe:transition-[translate] motion-safe:duration-200 details-open:beside-panel details-instant:transition-none",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
