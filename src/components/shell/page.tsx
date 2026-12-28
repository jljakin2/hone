import { type IconName, KindIcon } from "@/components/shell/icons";
import { cn } from "@/lib/utils";

import { SidebarToggle } from "@/components/app-frame/sidebar-toggle";
import { Logo } from "@/components/brand/logo";
import { SaveStatus } from "@/components/saving/save-status";
import { BarStatus } from "@/components/shell/bar-status";

/**
 * The page shell (decision 0045). Every page is a bar and a body, on one
 * centre line:
 *
 * - `list`: 60rem, 80rem on a large screen, centred. Inbox, Sources, Primitives, Atomic Essays, a tag.
 * - `document`: the reading measure, 40rem, centred. Home, import, export,
 *   starting an essay; a note, once it is rebuilt.
 * - `canvas`: edge to edge. The graph, the essays' board.
 *
 * A list opens with its own title, in the page and the largest thing on it
 * (`PageHead`), and its bar holds only controls. The bar's content sits in the
 * list's column on every page but the graph, and the title and the first row's
 * words start on the same x.
 *
 * `wide` is not a fourth type. It holds a screen whose inside still has side
 * columns (Gather, Write, a note) at the width it had before the shell, until
 * that screen is rebuilt as a document or a canvas.
 */
export type PageType = "list" | "document" | "canvas" | "wide";

/** Where the page under the bar puts what it adds to the bar's right end, such as a note's details and its menu. */
export const barEndId = "frame-bar-end";

// Read as the variable: the utility `max-w-list` has the theme's 60rem written into it, whatever a large screen sets.
const listColumn = "mx-auto w-full max-w-(--container-list)";

/** For a board that fills the screen: it runs on under a phone's dock, and its own tools stand clear of it by `--foot-room`. */
export const underDock = "-mb-(--dock-room)";

// Clear of the sidebar's toggle, and of the h beside it on a phone.
const clearOfToggle = "ps-18 md:ps-11";

// Where words start: clear of those while the column reaches them.
const xlInset = "xl:ps-step-5";
const wordsInset = cn(clearOfToggle, xlInset);
// A list has the same room at its end as at its start.
const listEnd = "md:pe-11 xl:pe-step-5";

/**
 * The one top bar. Left to right: the sidebar's toggle, the page's title with
 * its count, the page's views, then at the right its search, filters and sort,
 * one primary action, and a menu for the rest, then whether the writer's
 * words are saved. It stays put while the page scrolls, and nothing else on a
 * page holds page-level actions.
 */
export function PageBar({
  type,
  title,
  icon,
  views,
  children,
  heading = true,
  status = true,
  end = false,
  spread = false,
}: {
  type: PageType;
  /** Left out where the page says it itself, as a list does. */
  title?: React.ReactNode;
  /** The place's own icon, beside its title. */
  icon?: IconName;
  /** The page's views, as tabs at the bar's start. */
  views?: React.ReactNode;
  /** Search, filters and sort, then one primary action, then the page's menu. */
  children?: React.ReactNode;
  /** False where the page below carries its own first heading. */
  heading?: boolean;
  /** False where the controls place the bar's status line themselves, between their two halves. */
  status?: boolean;
  /** Leaves a place at the right end, named `barEndId`, for the page below to fill: empty, or holding what is passed. */
  end?: React.ReactNode;
  /**
   * For a thing with views of different page types, such as an essay's steps:
   * the bar runs the page's full width on every one of them, the title by the
   * sidebar's toggle, the views in the middle and the rest at the right, so
   * nothing in it moves from view to view or as a title loads. A phone's bar
   * has room for the views or the title, and drops the title.
   */
  spread?: boolean;
}) {
  const Title = heading ? "h1" : "p";
  // A list's bar is full of its controls: a sentence about the save is a row under them at any width, as on a phone.
  const full = !spread && title === undefined;
  return (
    <header
      data-page-bar=""
      // A long title never widens the page: in a spread bar it is the first thing to give way.
      className={cn(
        // Under a phone's notch the bar's ground runs to the top of the screen and its row starts below it.
        "sticky top-0 z-20 flex shrink-0 border-b bg-background pt-(--safe-top)",
        // A phone's bar has no room for a sentence about the save on any page: it grows by a row for one, as an essay's does.
        // `bar` is measured by its own width, not the window's: beside the sidebar it is shorter, and its controls close up.
        spread
          ? "flex-col contain-inline-size"
          : full
            ? "group/bar @container/bar flex-col"
            : "h-[calc(var(--spacing-bar)+var(--safe-top))] items-center max-md:h-auto max-md:flex-col max-md:items-stretch",
      )}
    >
      <div className="absolute start-0 top-(--safe-top) z-10 flex h-bar items-center md:start-step-2">
        <SidebarToggle />
        {/* A phone has no sidebar on screen to carry the logo. An essay's bar has no room for it beside the four steps. */}
        {!spread && <Logo variant="mark" className="pointer-events-none -ms-step-1 h-6 md:hidden" />}
      </div>
      <div
        className={cn(
          "relative flex min-w-0 items-center gap-step-2 pe-step-2",
          // The bar is 3rem with its line on every page: here the line is the header's, under this row.
          spread ? "-mb-px h-bar w-full shrink-0 ps-11 md:pe-step-3" : full ? "-mb-px h-bar shrink-0" : "h-full max-md:-mb-px max-md:h-bar max-md:shrink-0",
          spread ? "" : type === "canvas" ? cn("w-full", clearOfToggle) : cn(listColumn, wordsInset, type === "list" ? listEnd : "md:pe-step-5"),
        )}
      >
        {title !== undefined && (
          <div
            className={cn(
              // Out of a phone's way while the bar has something to say: see `GivesWay`.
              "flex min-w-0 shrink items-baseline gap-step-2 max-md:has-data-gone:hidden",
              // Short of room it is cut where it ends, its first part too, and never runs under the views.
              spread && "max-md:hidden md:flex-1 md:basis-0 md:overflow-hidden",
            )}
          >
            {icon && <KindIcon name={icon} className="self-center" />}
            <Title data-page-title="" className={cn("min-w-0 truncate", heading ? "text-title" : "text-ui font-medium")}>
              {title}
            </Title>
          </div>
        )}
        {views}
        {spread ? (
          // As wide as the title's side, so the views between them sit on the page's centre line.
          // What the list says, and offers to undo, is not in this bar: see `useStatus`. All is well is a mark here,
          // and what the writer has to read about their words is the row under these controls.
          <div className="flex min-w-0 flex-1 basis-0 items-center justify-end md:gap-step-1">
            <SaveStatus compact />
            {children}
          </div>
        ) : (
          <>
            {status && <BarStatus />}
            {!status && children}
            {/* Whether the writer's words are saved, said in one place on every page: after the bar's free middle and before
                its controls (a list's come after it by `order-2`), so what it says takes room from the middle and moves nothing. */}
            <div className={cn("flex shrink-0 items-center", !status && "order-1")}>
              <SaveStatus compact={full} />
            </div>
            {status && children}
          </>
        )}
        {end && (
          <div id={barEndId} className="order-2 flex shrink-0 items-center gap-step-1">
            {end === true ? null : end}
          </div>
        )}
      </div>
      {/* Where SaveStatus puts what has to be read. The bar grows by it and the page moves down, so it covers nothing. */}
      <div
        className={cn(
          "grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none has-[[data-line]]:grid-rows-[1fr]",
          !spread && !full && "md:hidden",
        )}
      >
        <div data-save-line="" className="min-h-0 overflow-hidden" />
      </div>
    </header>
  );
}

const bodyClass: Record<PageType, string> = {
  // A row's words start where the page's title does. On a phone the last row scrolls well clear of the dock and its fade.
  list: cn(listColumn, "flex flex-1 flex-col px-step-4 pt-step-2 pb-step-7 max-md:pb-24 md:ps-11", xlInset, listEnd),
  // The reading column, on the same centre line as a list.
  document: "flex w-full flex-1 flex-col items-center gap-step-5 px-step-4 py-step-5 md:px-step-5 *:w-full *:max-w-document",
  // A canvas fills what the bar leaves and places its own panels.
  canvas: "relative flex min-h-0 w-full flex-1 flex-col",
  wide: "mx-auto flex w-full max-w-6xl flex-1 flex-col gap-step-5 px-step-4 py-step-5 md:px-step-5",
};

/**
 * A list page's title, in the page and the largest thing on it, with how many
 * the list holds quiet beside it. Over a list with a pane beside it (`desk`)
 * it is a strip of a set height, which the panes leave room for.
 */
function PageHead({ title, icon, count, desk, className }: { icon?: IconName; title: React.ReactNode; count?: React.ReactNode; desk: boolean; className?: string }) {
  return (
    <div
      className={cn(
        "shrink-0 pt-step-5 pb-step-2 pe-step-4 ps-step-4 md:pt-step-6 md:pb-step-3 md:ps-11",
        xlInset,
        desk ? "lg:flex lg:h-page-head lg:items-center lg:border-b lg:py-0 lg:ps-step-5" : listColumn,
        className,
      )}
    >
      <div className="flex min-w-0 items-baseline gap-step-2">
        {icon && <KindIcon name={icon} className="self-center" />}
        <h1 data-page-title="" className="min-w-0 text-display text-balance">
          {title}
        </h1>
        {count !== undefined && (
          <span data-page-count="" className="ms-step-1 shrink-0 text-body text-muted-foreground tabular-nums">
            {count}
          </span>
        )}
      </div>
    </div>
  );
}

/** The page under the bar, at its type's width. */
export function PageBody({
  type,
  className,
  ...props
}: { type: PageType } & React.ComponentProps<"div">) {
  return <div data-page-body={type} className={cn(bodyClass[type], className)} {...props} />;
}

/**
 * A whole page: the bar, a list's title, then the body. `controls` is the bar's right side;
 * `list` is a list's controls, which sit on both sides of the bar's free
 * middle. `bar` is the bar's type where it is not the body's: the essays'
 * board is a canvas under the bar of the list it is another view of.
 */
export function Page({
  controls,
  list,
  children,
  className,
  headClassName,
  bar,
  title,
  icon,
  count,
  ...rest
}: Omit<React.ComponentProps<typeof PageBar>, "children" | "status"> & {
  /** How many the list holds, beside its title. */
  count?: React.ReactNode;
  /** For the title, where the page puts it away. */
  headClassName?: string;
  controls?: React.ReactNode;
  list?: React.ReactNode;
  bar?: PageType;
  children?: React.ReactNode;
  className?: string;
}) {
  const headed = rest.type === "list" || bar === "list";
  return (
    <>
      <PageBar {...rest} title={headed ? undefined : title} icon={headed ? undefined : icon} type={bar ?? rest.type} status={!list}>
        {list ?? controls}
      </PageBar>
      {headed && <PageHead title={title} icon={icon} count={count} desk={rest.type === "list" && bar === "canvas"} className={headClassName} />}
      <PageBody type={rest.type} className={className}>
        {children}
      </PageBody>
    </>
  );
}
