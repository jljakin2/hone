import { cn } from "@/lib/utils";

/**
 * An essay's page: one centred column at the reading measure, on Ideas, Gather
 * and Write, so each step's words start on the same edge and the claim is in
 * one place. While a panel is open at the page's right edge, the column stands
 * in the middle of what it leaves, narrower where that is less than its width.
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
