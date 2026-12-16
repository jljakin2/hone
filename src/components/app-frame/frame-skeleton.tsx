import { cn } from "cn";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";

// shadcn's sidebar writes this cookie each time the writer opens or collapses it.
export const sidebarCookie = "sidebar_state";

// Until the server has read the cookie, the skeleton is drawn open. This runs as
// the page is parsed, before it is painted, and folds the skeleton to the icon
// rail if that is how the writer left it, so the sidebar never jumps.
const foldIfCollapsed = `(function (sidebar) {
  if (sidebar && sidebar.dataset.slot === "sidebar" && /(?:^|; )${sidebarCookie}=false(?:;|$)/.test(document.cookie)) {
    sidebar.dataset.state = "collapsed";
    sidebar.dataset.collapsible = "icon";
  }
})(document.currentScript.previousElementSibling);`;

// Shared with the real frame, so the skeleton lines up with it exactly.
export const frameHeaderClass = "flex h-12 shrink-0 items-center gap-2 border-b px-2";
// A page marked data-page="wide" has a side column on a wide screen.
export const frameColumnClass =
  "mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 md:px-6 lg:has-data-[page=wide]:max-w-6xl";

// One sidebar row: an icon, and a label the icon rail hides. Fixed widths, so
// the server and the browser draw the same thing.
function Row({ label }: { label: string }) {
  return (
    <SidebarMenuItem>
      <div className="flex h-8 items-center gap-2 rounded-md px-2">
        <div className="size-4 shrink-0 overflow-hidden rounded-sm">
          <Skeleton className="size-full" />
        </div>
        <Skeleton className={cn("h-3.5 group-data-[collapsible=icon]:hidden", label)} />
      </div>
    </SidebarMenuItem>
  );
}

/**
 * The frame while it loads: the same sidebar, open or as a rail, and the same
 * header and page column, drawn in skeletons so nothing moves when it arrives.
 * Must sit inside a SidebarProvider.
 */
export function FrameSkeleton() {
  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader aria-hidden="true">
          <SidebarMenu>
            <Row label="w-28" />
            <Row label="w-24" />
            <Row label="w-20" />
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent aria-hidden="true">
          <SidebarGroup>
            <SidebarMenu>
              <Row label="w-14" />
              <Row label="w-20" />
              <Row label="w-16" />
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter aria-hidden="true">
          <SidebarMenu>
            <Row label="w-32" />
            <Row label="w-16" />
            <Row label="w-14" />
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      <script data-sidebar-cookie="" dangerouslySetInnerHTML={{ __html: foldIfCollapsed }} />
      <SidebarInset aria-busy="true">
        <header className={frameHeaderClass} aria-hidden="true">
          <Skeleton className="size-7" />
        </header>
        <div className={frameColumnClass} aria-hidden="true">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <ListSkeleton />
        </div>
      </SidebarInset>
    </>
  );
}
