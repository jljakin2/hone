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
              className="min-w-0 flex-1 font-medium"
            >
              <Avatar size="sm" className="size-4 rounded-sm">
                <AvatarFallback className="rounded-sm text-[0.625rem]">{workspaceName[0]}</AvatarFallback>
              </Avatar>
              <span className="truncate">{workspaceName}</span>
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
                {sections.map(({ href, label, icon: Icon }) => {
                  const current = pathname === href;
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
                <SidebarMenuItem>
                  {/* Essays has no screen until the writing cards. */}
                  <SidebarMenuButton aria-disabled="true" tooltip="Essays, not built yet" className="opacity-50">
                    <PenLineIcon aria-hidden="true" strokeWidth={1.5} />
                    <span>Essays</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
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
              className="text-muted-foreground"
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
              className="text-muted-foreground"
            >
              <FolderOutputIcon aria-hidden="true" strokeWidth={1.5} />
              <span>Export notes</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarGroup className="p-0">
          <SidebarGroupLabel>Members</SidebarGroupLabel>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton render={<div />} tooltip={memberEmail} className="cursor-default hover:bg-transparent">
                <Avatar size="sm" className="size-4">
                  <AvatarFallback className="text-[0.625rem]">{memberEmail[0]?.toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="truncate">{memberEmail}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <form action={signOut}>
          <SidebarMenuButton type="submit" tooltip="Sign out" className="text-muted-foreground">
            <LogOutIcon aria-hidden="true" strokeWidth={1.5} />
            <span>Sign out</span>
          </SidebarMenuButton>
        </form>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
