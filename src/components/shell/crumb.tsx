import { ChevronLeftIcon } from "lucide-react";
import Link from "next/link";

import { type IconName, KindIcon } from "@/components/shell/icons";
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
  icon,
  follow,
  cut,
  onPage = false,
}: {
  href: string;
  /** The list's name. */
  children: React.ReactNode;
  /** What is open. Left out while it is not known. */
  title?: string;
  /** Said in place of a title that is empty. */
  untitled?: string;
  /** What is open, as its icon beside the title. */
  icon?: IconName;
  /** A selector for the field on the page that holds the title, so the bar follows it as it is typed. */
  follow?: string;
  /** Where a long title gives way: its middle, or its end. */
  cut?: "middle" | "end";
  /**
   * The page under the bar opens with this title in full, as a note's does. A
   * phone's bar is then the way back alone, as in Apple Notes and Obsidian:
   * it has no room to say the title whole, and half a word says nothing.
   */
  onPage?: boolean;
}) {
  return (
    <span className="flex max-w-full min-w-0 items-center gap-step-1">
      <Link
        href={href}
        className={cn("-mx-step-1 inline-flex h-control items-center max-md:h-touch", cut === "end" ? "min-w-0" : "shrink-0", onPage && "max-md:min-w-0 max-md:shrink", "rounded-md px-step-1 font-normal text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50")}
      >
        {onPage && <ChevronLeftIcon aria-hidden="true" strokeWidth={1.5} className="-ms-step-1 size-4 shrink-0 md:hidden" />}
        {/* In a bar short of room (an essay's, with its steps) the list's name gives way too. */}
        <span className="truncate">{children}</span>
      </Link>
      {title !== undefined && (
        <span className={cn("contents", onPage && "max-md:hidden")}>
          <span aria-hidden="true" className="shrink-0 px-step-1 font-normal text-muted-foreground/60">
            /
          </span>
          {icon && <KindIcon name={icon} className="me-step-2 self-center" />}
          <BarTitle title={title} untitled={untitled} follow={follow} cut={cut} />
        </span>
      )}
    </span>
  );
}
