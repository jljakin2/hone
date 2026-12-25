import { cn } from "@/lib/utils";

/**
 * An essay's page: one centred column at the reading measure, on Ideas and on
 * Write, so the claim at its head is in one place on both. `panel` says a
 * panel is open at the page's right edge, and the column makes room for it.
 */
export function EssayPage({
  panel = false,
  className,
  children,
}: {
  panel?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-page-body="document"
      className="@container/essay flex w-full flex-1 flex-col"
    >
      <div
        data-panel={panel || undefined}
        className={cn(
          "essay-column mx-auto flex w-full flex-1 flex-col pb-24 text-reading motion-safe:transition-[translate] motion-safe:duration-200 data-panel:beside-panel",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
