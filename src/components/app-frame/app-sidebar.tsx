"use client";

import {
  FolderInputIcon,
  FolderOutputIcon,
  InboxIcon,
  LogOutIcon,
  NotebookTextIcon,
  PenLineIcon,
  SearchIcon,
  SquarePenIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ThemeMenu } from "@/components/app-frame/theme-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

const sections = [
  { href: "/inbox", label: "Inbox", icon: InboxIcon },
  { href: "/notecards", label: "Notecards", icon: NotebookTextIcon },
  // A piece's own pages sit under Essays.
  { href: "/essays", label: "Essays", icon: PenLineIcon, also: "/pieces/" },
] as const;

/**
 * The owner's shell (decision 0002): Option A's named sidebar, which collapses
 * to Option B's icon rail. On a phone it opens as a menu sheet.
 */
export function AppSidebar({
  workspaceName,
  memberEmail,
  signOut,
}: {
  workspaceName: string;
  memberEmail: string;
  signOut: () => Promise<void>;
}) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  // On a phone the sheet closes once the writer has picked where to go.
  const closeSheet = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
            <SidebarMenuButton
              render={<Link href="/" onClick={closeSheet} />}
              tooltip={workspaceName}
              className="min-w-0 flex-1"
            >
              <span
                aria-hidden="true"
                className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-muted text-xs text-muted-foreground"
              >
                {workspaceName[0]}
              </span>
              <span className="truncate font-medium">{workspaceName}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              render={<Link href="/notecards" onClick={closeSheet} />}
              tooltip="Search notes"
            >
              <SearchIcon aria-hidden="true" />
              <span>Search notes</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link href="/notes/new" onClick={closeSheet} />} tooltip="New note">
              <SquarePenIcon aria-hidden="true" />
              <span>New note</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Sections</SidebarGroupLabel>
          <SidebarGroupContent>
            <nav aria-label="Sections">
              <SidebarMenu>
                {sections.map((section) => {
                  const { href, label, icon: Icon } = section;
                  const current = pathname === href || ("also" in section && pathname.startsWith(section.also));
                  return (
                    <SidebarMenuItem key={href}>
                      <SidebarMenuButton
                        render={
                          <Link href={href} aria-current={current ? "page" : undefined} onClick={closeSheet} />
                        }
                        isActive={current}
                        tooltip={label}
                      >
                        <Icon aria-hidden="true" strokeWidth={1.5} />
                        <span>{label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              render={
                <Link
                  href="/import"
                  aria-current={pathname === "/import" ? "page" : undefined}
                  onClick={closeSheet}
                />
              }
              isActive={pathname === "/import"}
              tooltip="Import notes"
              variant="muted"
            >
              <FolderInputIcon aria-hidden="true" strokeWidth={1.5} />
              <span>Import notes</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              render={
                <Link
                  href="/export"
                  aria-current={pathname === "/export" ? "page" : undefined}
                  onClick={closeSheet}
                />
              }
              isActive={pathname === "/export"}
              tooltip="Export notes"
              variant="muted"
            >
              <FolderOutputIcon aria-hidden="true" strokeWidth={1.5} />
              <span>Export notes</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <ThemeMenu />
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="relative flex w-full min-w-0 flex-col">
          <SidebarGroupLabel>Members</SidebarGroupLabel>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton render={<div />} tooltip={memberEmail} variant="static">
                <Avatar size="sm">
                  <AvatarFallback>{memberEmail[0]?.toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="truncate">{memberEmail}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </div>
        <form action={signOut}>
          <SidebarMenuButton type="submit" tooltip="Sign out" variant="muted">
            <LogOutIcon aria-hidden="true" strokeWidth={1.5} />
            <span>Sign out</span>
          </SidebarMenuButton>
        </form>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
