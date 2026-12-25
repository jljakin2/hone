import { cn } from "cn";

import { Logo } from "@/components/brand/logo";
import { ListSkeleton } from "@/components/notes/list-skeleton";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";

// shadcn's sidebar writes this cookie each time the writer opens or collapses it.
export const sidebarCookie = "sidebar_state";

const collapsedCookie = `(?:^|; )${sidebarCookie}=false(?:;|$)`;

/** Whether the writer left the sidebar collapsed, from the page's cookies. */
export function leftCollapsed(cookie: string): boolean {
  return new RegExp(collapsedCookie).test(cookie);
}

// The frame is drawn open on the server, which does not read the cookie, so the
// frame can be sent before anything is looked up. This runs as the page is
// parsed, before it is painted, and folds the sidebar just before it to the
// icon rail if that is how the writer left it, so the sidebar never jumps.
const foldIfCollapsed = `(function (sidebar) {
  if (sidebar && sidebar.dataset.slot === "sidebar" && /${collapsedCookie}/.test(document.cookie)) {
    sidebar.dataset.state = "collapsed";
    sidebar.dataset.collapsible = "icon";
  }
})(document.currentScript.previousElementSibling);`;

/** Folds the sidebar drawn just before it, as the page is parsed. See foldIfCollapsed. */
export function FoldIfCollapsed() {
  return <script data-sidebar-cookie="" dangerouslySetInnerHTML={{ __html: foldIfCollapsed }} />;
}

// How many essays in progress the sidebar lists under Atomic Essays.
export const sidebarPieces = 5;

// The cookie in which the sidebar keeps how many it listed last, on this device.
export const essayRowsCookie = "sidebar_essays";

// The essays in progress push Views down, and the skeleton is drawn before
// anyone knows how many there are. The sidebar notes the number each time it
// is drawn, and this, run as the page is parsed, shows that many of the
// skeleton's rows just before it, before they are painted, so nothing below
// them moves when the essays arrive. On a device that has never drawn the
// sidebar it shows none.
const holdEssayRows = `(function (list) {
  var kept = /(?:^|; )${essayRowsCookie}=(\\d+)/.exec(document.cookie);
  for (var i = Math.min(list.children.length, kept ? Number(kept[1]) : 0); i--; ) list.children[i].hidden = false;
  list.hidden = !kept || kept[1] === "0";
})(document.currentScript.previousElementSibling);`;

// Shared with the real frame, so the skeleton lines up with it exactly.
// A note's page draws its own controls over the right end of the bar; on a phone the search button makes room for them.
// Not for a note the writer has left, which the router keeps in the document, hidden by a style on a box round it.
export const frameHeaderClass =
  "flex h-12 shrink-0 items-center gap-2 border-b px-2 max-md:[main:has([data-note-controls]:not([style*=none]_*))_&]:pe-28";
export const frameColumnClass = "mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 md:px-6";
// For a page with a side column on a wide screen. See FrameColumn.
export const wideColumnClass = `${frameColumnClass} lg:max-w-6xl`;
// For the graph, which fills the window. See FrameColumn.
export const fullColumnClass = "relative flex min-h-0 w-full flex-1 flex-col";

/**
 * The logo at the top of the sidebar: the wordmark when it is open, the h when
 * it is an icon rail. Drawn the same in the skeleton, so nothing moves when the
 * sidebar's data arrives.
 */
export function SidebarLogo() {
  return (
    <div className="flex h-8 items-center px-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
      <Logo variant="wordmark-small" className="h-5.5 group-data-[collapsible=icon]:hidden" />
      <Logo variant="mark" className="hidden h-6 group-data-[collapsible=icon]:block" />
    </div>
  );
}

// One sidebar row: an icon, and a label the icon rail hides. Fixed widths, so
// the server and the browser draw the same thing.
function Row({ label, children }: { label: string; children?: React.ReactNode }) {
  return (
    <SidebarMenuItem>
      <div className="flex h-8 items-center gap-2 rounded-md px-2">
        <div className="size-4 shrink-0 overflow-hidden rounded-sm">
          <Skeleton className="size-full" />
        </div>
        <Skeleton className={cn("h-3.5 group-data-[collapsible=icon]:hidden", label)} />
      </div>
      {children}
    </SidebarMenuItem>
  );
}

// The essays in progress under Atomic Essays: every row the sidebar could
// list, hidden until the script after them shows as many as it listed last.
function EssayRows() {
  return (
    <>
      <SidebarMenuSub hidden>
        {Array.from({ length: sidebarPieces }, (_, row) => (
          <SidebarMenuSubItem key={row} hidden>
            <div className="flex h-7 items-center px-2">
              <Skeleton className="h-3.5 w-28" />
            </div>
          </SidebarMenuSubItem>
        ))}
      </SidebarMenuSub>
      <script dangerouslySetInnerHTML={{ __html: holdEssayRows }} />
    </>
  );
}

// One named group of rows: its label, or on the icon rail the divider that stands in for it.
function RowGroup({ children }: { children: React.ReactNode }) {
  return (
    <SidebarGroup>
      <SidebarSeparator className="mx-0 -mt-2 mb-2 hidden group-data-[collapsible=icon]:block" />
      <div className="flex h-8 items-center px-2 group-data-[collapsible=icon]:hidden">
        <Skeleton className="h-3 w-8" />
      </div>
      <SidebarMenu>{children}</SidebarMenu>
    </SidebarGroup>
  );
}

/** The sidebar while its data loads, open or as a rail as the provider says. Must sit inside a SidebarProvider. */
export function SidebarSkeleton() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader aria-hidden="true">
        <SidebarLogo />
      </SidebarHeader>
      <SidebarContent aria-hidden="true">
        <SidebarGroup>
          <SidebarMenu>
            <Row label="w-12" />
          </SidebarMenu>
        </SidebarGroup>
        <RowGroup>
          <Row label="w-12" />
          <Row label="w-14" />
          <Row label="w-20" />
          <Row label="w-24">
            <EssayRows />
          </Row>
        </RowGroup>
        <RowGroup>
          <Row label="w-12" />
        </RowGroup>
      </SidebarContent>
      <SidebarFooter aria-hidden="true">
        <SidebarMenu>
          <Row label="w-20" />
          <Row label="w-28" />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

/** The page's column while the writer's session is read, drawn in placeholders that do not pulse. */
export function PageSkeleton() {
  return (
    <div className={frameColumnClass} aria-busy="true">
      <div aria-hidden="true" className="flex flex-col gap-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <ListSkeleton />
    </div>
  );
}
