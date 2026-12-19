"use client";

import { HouseIcon, InboxIcon, NotebookTextIcon, PenLineIcon, SearchIcon, SquarePenIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { SidebarLogo } from "@/components/app-frame/frame-skeleton";
import { type Place, useCurrentPlace } from "@/components/app-frame/place";
import { WorkspaceMenu } from "@/components/app-frame/workspace-menu";
import { openCapture } from "@/components/inbox/editable";
import { useInboxCount } from "@/components/inbox/inbox-count";
import { focusNoteSearch } from "@/components/notes/note-filters";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

export type SidebarPiece = { id: string; claim: string };

const places = [
  { place: "home", href: "/", label: "Home", icon: HouseIcon },
  { place: "inbox", href: "/inbox", label: "Inbox", icon: InboxIcon },
  { place: "notecards", href: "/notecards", label: "Notecards", icon: NotebookTextIcon },
  { place: "essays", href: "/essays", label: "Essays", icon: PenLineIcon },
] as const satisfies readonly { place: Place; href: string; label: string; icon: unknown }[];

/**
 * The frame's sidebar (decisions 0002 and 0014), under the logo, in three
 * tiers. At the top the workspace menu, holding everything about the workspace and the account. Under
 * it the two things the writer does from anywhere, quiet: a new note and
 * search. Then, set apart, the places they work, with the inbox's count and
 * the essays in progress under Essays. It collapses to an icon rail in the same
 * order, and on a phone it opens as a sheet.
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
  // The piece open, when it is listed under Essays; otherwise Essays itself is the page.
  const listedPiece = pieces.some(isOpen);
  // On a phone the sheet closes once the writer has picked where to go.
  const closeSheet = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarLogo />
        <SidebarMenu>
          <SidebarMenuItem>
            <WorkspaceMenu
              workspaceName={workspaceName}
              memberEmail={memberEmail}
              isActive={current === "workspace"}
            />
          </SidebarMenuItem>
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
              tooltip="New note"
              variant="muted"
            >
              <SquarePenIcon aria-hidden="true" strokeWidth={1.5} />
              <span>New note</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              render={
                <Link
                  href="/notecards?search"
                  onClick={(event) => {
                    closeSheet();
                    // Already on Notecards: there is nowhere to go, only the field to type in.
                    if (pathname === "/notecards" && focusNoteSearch()) event.preventDefault();
                  }}
                />
              }
              tooltip="Search notes"
              variant="muted"
            >
              <SearchIcon aria-hidden="true" strokeWidth={1.5} />
              <span>Search notes</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Sections">
            <SidebarMenu>
              {places.map(({ place, href, label, icon: Icon }) => {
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
                      <SidebarMenuSub aria-label="Essays in progress">
                        {pieces.map((piece) => {
                          const open = isOpen(piece);
                          return (
                            <SidebarMenuSubItem key={piece.id}>
                              <SidebarMenuSubButton
                                render={
                                  <Link
                                    href={`/pieces/${piece.id}`}
                                    aria-current={open ? "page" : undefined}
                                    onClick={closeSheet}
                                  />
                                }
                                isActive={open}
                                variant="muted"
                              >
                                {piece.claim ? (
                                  <span>{piece.claim}</span>
                                ) : (
                                  <span className="italic">No claim yet</span>
                                )}
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          );
                        })}
                      </SidebarMenuSub>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
