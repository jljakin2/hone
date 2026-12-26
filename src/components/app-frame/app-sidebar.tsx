"use client";

import {
  HouseIcon,
  InboxIcon,
  LibraryIcon,
  type LucideIcon,
  NotebookTextIcon,
  PenLineIcon,
  SearchIcon,
  SquarePenIcon,
  TagsIcon,
  UnlinkIcon,
  WaypointsIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId } from "react";

import { essayRowsCookie, SidebarLogo } from "@/components/app-frame/frame-skeleton";
import { type Place, useCurrentPlace } from "@/components/app-frame/place";
import { WorkspaceMenu } from "@/components/app-frame/workspace-menu";
import { appKeys } from "@/components/command-menu/app-keys";
import { openCommandMenu } from "@/components/command-menu/command-menu";
import { Keys } from "@/components/command-menu/keys";
import { KeysPanel } from "@/components/command-menu/keys-panel";
import { openCapture } from "@/components/inbox/editable";
import { useInboxCount } from "@/components/inbox/inbox-count";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { notLinked } from "@/lib/notes/note-input";

export type SidebarPiece = { id: string; claim: string };

type PlaceLink = { place: Place; href: string; label: string; icon: LucideIcon };

const home: PlaceLink = { place: "home", href: "/", label: "Home", icon: HouseIcon };

// What the writer collects and makes, then the ways of looking at it.
const groups: { label: string; places: PlaceLink[] }[] = [
  {
    label: "Library",
    places: [
      { place: "inbox", href: "/inbox", label: "Inbox", icon: InboxIcon },
      { place: "sources", href: "/sources", label: "Sources", icon: LibraryIcon },
      { place: "notecards", href: "/notecards", label: "Primitives", icon: NotebookTextIcon },
      { place: "essays", href: "/essays", label: "Atomic Essays", icon: PenLineIcon },
      { place: "tags", href: "/tags", label: "Tags", icon: TagsIcon },
    ],
  },
  {
    label: "Views",
    places: [
      { place: "graph", href: "/graph", label: "Graph", icon: WaypointsIcon },
      { place: "not-linked", href: notLinked.href, label: notLinked.label, icon: UnlinkIcon },
    ],
  },
];

/** A named group of places. On the icon rail, where the label is hidden, a divider parts it from the group above. */
function PlaceGroup({ label, children }: { label: string; children: React.ReactNode }) {
  const labelId = useId();
  return (
    <SidebarGroup role="group" aria-labelledby={labelId}>
      <SidebarSeparator className="mx-0 -mt-2 mb-2 hidden group-data-[collapsible=icon]:block" />
      <SidebarGroupLabel id={labelId}>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>{children}</SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

// A row's key, at its right edge: not on the icon rail, and not on a phone, which has no keys.
const keyHint = "ms-auto group-data-[collapsible=icon]:hidden max-md:hidden";

/**
 * The frame's sidebar (decisions 0002, 0014, 0030, 0042 and 0045): the logo,
 * then the two things done from anywhere, New capture and Search, each with
 * its key, as in Linear; then Home and the places the writer works in two
 * named groups, with the inbox's count and the essays in progress under
 * Atomic Essays, and Tags after them. At its foot, the workspace menu, which holds everything
 * about the workspace and the account and opens upward, and the keys. The top
 * bar belongs to the page. It collapses to an icon rail in the same order, a
 * divider standing in for each group's label, and on a phone it opens as a
 * sheet.
 */
export function AppSidebar({
  workspaceName,
  memberEmail,
  inboxCount,
  pieces,
}: {
  workspaceName: string;
  memberEmail: string;
  inboxCount: number;
  /** The essays in progress, the last changed first. */
  pieces: SidebarPiece[];
}) {
  const pathname = usePathname();
  const current = useCurrentPlace(pathname);
  const waitingInInbox = useInboxCount(inboxCount);
  const { isMobile, setOpenMobile } = useSidebar();
  const isOpen = (piece: SidebarPiece) =>
    pathname === `/pieces/${piece.id}` || pathname.startsWith(`/pieces/${piece.id}/`);
  // The piece open, when it is listed under Atomic Essays; otherwise Atomic Essays itself is the page.
  const listedPiece = pieces.some(isOpen);
  // On a phone the sheet closes once the writer has picked where to go.
  const closeSheet = () => {
    if (isMobile) setOpenMobile(false);
  };

  // For the skeleton, the next time the page loads. See holdEssayRows.
  useEffect(() => {
    document.cookie = `${essayRowsCookie}=${pieces.length}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  }, [pieces.length]);

  const row = ({ place, href, label, icon: Icon }: PlaceLink) => {
    const here = current === place && (place !== "essays" || !listedPiece);
    const waiting = place === "inbox" ? waitingInInbox : 0;
    return (
      <SidebarMenuItem key={place}>
        <SidebarMenuButton
          render={<Link href={href} aria-current={here ? "page" : undefined} onClick={closeSheet} />}
          isActive={current === place}
          tooltip={waiting ? `${label}, ${waiting} waiting` : label}
        >
          <Icon aria-hidden="true" strokeWidth={1.5} />
          <span>{label}</span>
        </SidebarMenuButton>
        {waiting > 0 && (
          <SidebarMenuBadge>
            {waiting}
            <span className="sr-only"> waiting</span>
          </SidebarMenuBadge>
        )}
        {place === "essays" && pieces.length > 0 && (
          <SidebarMenuSub aria-label="Atomic essays in progress">
            {pieces.map((piece) => {
              const open = isOpen(piece);
              return (
                <SidebarMenuSubItem key={piece.id}>
                  <SidebarMenuSubButton
                    render={
                      <Link
                        href={`/pieces/${piece.id}`}
                        // The whole claim, which the sidebar cuts short.
                        title={piece.claim || undefined}
                        aria-current={open ? "page" : undefined}
                        onClick={closeSheet}
                      />
                    }
                    isActive={open}
                    variant="muted"
                  >
                    {piece.claim ? <span>{piece.claim}</span> : <span className="italic">No claim yet</span>}
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        )}
      </SidebarMenuItem>
    );
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarLogo />
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                render={
                  <Link
                    href="/inbox?new"
                    onClick={(event) => {
                      // A new tab or window follows the link as it is.
                      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      closeSheet();
                      // The capture opens in place, on any page.
                      event.preventDefault();
                      openCapture();
                    }}
                  />
                }
                tooltip="New capture"
              >
                <SquarePenIcon aria-hidden="true" strokeWidth={1.5} />
                <span>New capture</span>
                <Keys keys={appKeys.newNote.keys[0]} className={keyHint} />
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                aria-label="Search and commands"
                tooltip="Search"
                onClick={() => {
                  closeSheet();
                  openCommandMenu();
                }}
              >
                <SearchIcon aria-hidden="true" strokeWidth={1.5} />
                <span>Search</span>
                <Keys keys={appKeys.menu.keys[1]} className={keyHint} joined />
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <nav aria-label="Sections" className="flex flex-col">
          <SidebarGroup>
            <SidebarMenu>{row(home)}</SidebarMenu>
          </SidebarGroup>
          {groups.map((group) => (
            <PlaceGroup key={group.label} label={group.label}>
              {group.places.map(row)}
            </PlaceGroup>
          ))}
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
            <WorkspaceMenu
              workspaceName={workspaceName}
              memberEmail={memberEmail}
              isActive={current === "workspace"}
            />
            {/* Every key and what it does; not on a phone. */}
            <KeysPanel />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
