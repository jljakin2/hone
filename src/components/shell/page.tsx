import { cn } from "@/lib/utils";

import { SidebarToggle } from "@/components/app-frame/sidebar-toggle";
import { BarStatus } from "@/components/shell/bar-status";

/**
 * The page shell (decision 0044). Every page is a bar and a body, and one of
 * three types sets the width of both:
 *
 * - `list`: 60rem. Inbox, Sources, Primitives, Atomic Essays, a tag.
 * - `document`: the reading measure, 40rem, starting on a list's left edge.
 *   Home, import, export, starting an essay; a note, once it is rebuilt.
 * - `canvas`: edge to edge. The graph, the whiteboard.
 *
 * `wide` is not a fourth type. It holds a screen whose inside still has side
 * columns (Gather, Write, a note) at the width it had before the shell, until
 * that screen is rebuilt as a document or a canvas.
 */
export type PageType = "list" | "document" | "canvas" | "wide";

// The bar's content and the body share one column, so the title in the bar and
// the first row under it start on the same x.
const column: Record<PageType, string> = {
  list: "mx-auto w-full max-w-list",
  // A document's column starts where a list's does, so a title never moves between pages.
  document: "mx-auto w-full max-w-list",
  canvas: "w-full",
  wide: "mx-auto w-full max-w-6xl",
};

// Where the column reaches the sidebar's toggle, the title starts after it.
const barInset: Record<PageType, string> = {
  list: "ps-11 pe-step-2 md:pe-step-5 xl:ps-step-5",
  document: "ps-11 pe-step-2 md:pe-step-5 xl:ps-step-5",
  canvas: "ps-11 pe-step-2",
  wide: "ps-11 pe-step-2 md:pe-step-5 min-[90rem]:ps-step-5",
};

/**
 * The one top bar. Left to right: the sidebar's toggle, the page's title with
 * its count, the page's views, then at the right its search, filters and sort,
 * one primary action, and a menu for the rest. It stays put while the page
 * scrolls, and nothing else on a page holds page-level actions.
 */
export function PageBar({
  type,
  title,
  count,
  views,
  children,
  heading = true,
  status = true,
}: {
  type: PageType;
  title: React.ReactNode;
  /** How many the list holds, or "36 of 562" when it is narrowed. */
  count?: React.ReactNode;
  /** The page's views, as tabs beside the title. */
  views?: React.ReactNode;
  /** Search, filters and sort, then one primary action, then the page's menu. */
  children?: React.ReactNode;
  /** False where the page below carries its own first heading. */
  heading?: boolean;
  /** False where the controls place the bar's status line themselves, between their two halves. */
  status?: boolean;
}) {
  const Title = heading ? "h1" : "p";
  return (
    <header
      data-page-bar=""
      className="sticky top-0 z-20 flex h-bar shrink-0 items-center border-b bg-background"
    >
      <div className="absolute inset-y-0 start-step-2 z-10 flex items-center">
        <SidebarToggle />
      </div>
      <div className={cn("relative flex h-full min-w-0 items-center gap-step-2", column[type], barInset[type])}>
        <div className="flex min-w-0 shrink items-baseline gap-step-2">
          <Title className="truncate text-ui font-medium">{title}</Title>
          {count !== undefined && (
            <span data-page-count="" className="shrink-0 text-caption text-muted-foreground tabular-nums">
              {count}
            </span>
          )}
        </div>
        {views}
        {status && <BarStatus />}
        {children}
      </div>
    </header>
  );
}

/**
 * How many a list holds: "562", or "36 of 562" when it is narrowed. It keeps
 * the room of its longest form, so narrowing the list moves nothing in the bar.
 */
export function Count({ shown, all }: { shown: number; all: number }) {
  return (
    <span className="relative inline-block whitespace-nowrap">
      <span aria-hidden="true" className="invisible max-md:hidden">
        {all} of {all}
      </span>
      <span className="md:absolute md:inset-y-0 md:start-0">{shown === all ? all : `${shown} of ${all}`}</span>
    </span>
  );
}

const bodyClass: Record<PageType, string> = {
  list: "flex flex-1 flex-col px-step-4 pt-step-2 pb-step-7 md:px-step-5",
  document: "flex flex-1 flex-col gap-step-5 px-step-4 py-step-5 md:px-step-5 *:max-w-document",
  // A canvas fills what the bar leaves and places its own panels.
  canvas: "relative flex min-h-0 flex-1 flex-col",
  wide: "flex flex-1 flex-col gap-step-5 px-step-4 py-step-5 md:px-step-5",
};

/** The page under the bar, at its type's width. */
export function PageBody({
  type,
  className,
  ...props
}: { type: PageType } & React.ComponentProps<"div">) {
  return <div data-page-body={type} className={cn(column[type], bodyClass[type], className)} {...props} />;
}

/**
 * A whole page: the bar, then the body, both at the type's width. `controls`
 * is the bar's right side; `list` is a list's controls, which sit on both
 * sides of the bar's free middle.
 */
export function Page({
  controls,
  list,
  children,
  className,
  ...bar
}: Omit<React.ComponentProps<typeof PageBar>, "children" | "status"> & {
  controls?: React.ReactNode;
  list?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <>
      <PageBar {...bar} status={!list}>
        {list ?? controls}
      </PageBar>
      <PageBody type={bar.type} className={className}>
        {children}
      </PageBody>
    </>
  );
}
