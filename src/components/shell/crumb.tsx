import Link from "next/link";

import { BarTitle } from "@/components/shell/bar-title";
import { cn } from "@/lib/utils";

/**
 * The bar's title on a page opened from a list: the list, as the way back to
 * it, then what is open, "Primitives / A title". The title starts where a
 * list's title does, so the bar does not jump on the way in or out.
 */
export function Crumb({
  href,
  children,
  title,
  untitled,
  follow,
  cut,
}: {
  href: string;
  /** The list's name. */
  children: React.ReactNode;
  /** What is open. Left out while it is not known. */
  title?: string;
  /** Said in place of a title that is empty. */
  untitled?: string;
  /** A selector for the field on the page that holds the title, so the bar follows it as it is typed. */
  follow?: string;
  /** Where a long title gives way: its middle, or its end. */
  cut?: "middle" | "end";
}) {
  return (
    <span className="flex max-w-full min-w-0 items-center gap-step-1">
      <Link
        href={href}
        className={cn("-mx-step-1 inline-flex h-control items-center", cut === "end" ? "min-w-0" : "shrink-0", " rounded-md px-step-1 font-normal text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50")}
      >
        {/* In a bar short of room (an essay's, with its steps) the list's name gives way too. */}
        <span className="truncate">{children}</span>
      </Link>
      {title !== undefined && (
        <>
          <span aria-hidden="true" className="shrink-0 px-step-1 font-normal text-muted-foreground/60">
            /
          </span>
          <BarTitle title={title} untitled={untitled} follow={follow} cut={cut} />
        </>
      )}
    </span>
  );
}
