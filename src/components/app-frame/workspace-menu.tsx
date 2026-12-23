"use client";

import {
  ChevronsUpDownIcon,
  FolderInputIcon,
  FolderOutputIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  SunIcon,
  SunMoonIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";
import { leave } from "@/lib/auth/leave";

const themes = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "System", icon: MonitorIcon },
] as const;

/**
 * The workspace's name at the foot of the sidebar, opening everything about the
 * workspace and the account: who is in it, bringing notes in and out, the
 * theme on this device, and signing out. As in Linear, none of it takes a row
 * of its own in the sidebar.
 */
export function WorkspaceMenu({
  workspaceName,
  memberEmail,
  isActive,
}: {
  workspaceName: string;
  memberEmail: string;
  /** On a page reached from this menu, such as import. */
  isActive: boolean;
}) {
  const { theme, setTheme } = useTheme();
  // In a transition, so a failure reaches the error page instead of vanishing.
  const [signingOut, startSignOut] = useTransition();
  const { isMobile, state, setOpenMobile } = useSidebar();
  // On a phone the sheet closes once the writer has picked, as it does for a place.
  const closeSheet = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <DropdownMenu>
      <SidebarMenuButton
        render={<DropdownMenuTrigger />}
        aria-label={`${workspaceName}, workspace menu`}
        tooltip={workspaceName}
        isActive={isActive}
      >
        <span
          aria-hidden="true"
          className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-primary text-xs font-medium text-primary-foreground"
        >
          {workspaceName[0]?.toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">{workspaceName}</span>
        <ChevronsUpDownIcon aria-hidden="true" strokeWidth={1.5} className="text-muted-foreground" />
      </SidebarMenuButton>
      {/* At the sidebar's foot it opens upward; from the rail, to its right, along the foot. */}
      <DropdownMenuContent
        side={isMobile || state === "expanded" ? "top" : "right"}
        align={isMobile || state === "expanded" ? "start" : "end"}
        className="w-60"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">{memberEmail}</DropdownMenuLabel>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <UsersIcon aria-hidden="true" strokeWidth={1.5} />
              Members
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-64">
              <DropdownMenuGroup>
                <DropdownMenuLabel>In {workspaceName}</DropdownMenuLabel>
                <DropdownMenuItem closeOnClick={false}>
                  <span className="min-w-0 flex-1 truncate">{memberEmail}</span>
                  <Badge variant="outline">Owner</Badge>
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLinkItem render={<Link href="/import" onClick={closeSheet} />}>
            <FolderInputIcon aria-hidden="true" strokeWidth={1.5} />
            Import a vault
          </DropdownMenuLinkItem>
          <DropdownMenuLinkItem render={<Link href="/export" onClick={closeSheet} />}>
            <FolderOutputIcon aria-hidden="true" strokeWidth={1.5} />
            Export a vault
          </DropdownMenuLinkItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <SunMoonIcon aria-hidden="true" strokeWidth={1.5} />
              Theme
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Theme on this device</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={theme}
                  onValueChange={(value: string) => {
                    setTheme(value);
                    closeSheet();
                  }}
                >
                  {themes.map(({ value, label, icon: Icon }) => (
                    <DropdownMenuRadioItem key={value} value={value} closeOnClick>
                      <Icon aria-hidden="true" strokeWidth={1.5} />
                      {label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signingOut}
          onClick={() => startSignOut(leave)}
        >
          <LogOutIcon aria-hidden="true" strokeWidth={1.5} />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
