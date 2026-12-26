"use client";

import {
  ChevronsUpDownIcon,
  FolderInputIcon,
  FolderOutputIcon,
  KeyboardIcon,
  LogOutIcon,
  SettingsIcon,
  SunMoonIcon,
} from "lucide-react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useTransition } from "react";

import { appKeys } from "@/components/command-menu/app-keys";
import { Keys } from "@/components/command-menu/keys";
import { openKeysPanel } from "@/components/command-menu/keys-panel";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";
import { leave } from "@/lib/auth/leave";

/**
 * The workspace's name at the foot of the sidebar, opening the one menu about
 * the workspace and the account (decision 0049): whose it is at its head;
 * then Settings, where everything here is also set out and explained, with
 * the two things done from anywhere, the theme and the keys, each with its
 * key; then the vault in and out; and signing out last and alone. Every item
 * is in the command menu under the same words. As in Linear, none of it takes
 * a row of its own in the sidebar.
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
  const { resolvedTheme, setTheme } = useTheme();
  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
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
        data-workspace-menu=""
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
        className="w-72"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="h-10 flex-col items-start justify-center gap-0">
            <span className="max-w-full truncate text-ui font-medium text-foreground">{workspaceName}</span>
            <span className="max-w-full truncate">{memberEmail}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLinkItem render={<Link href="/settings" onClick={closeSheet} />}>
            <SettingsIcon aria-hidden="true" />
            Settings
          </DropdownMenuLinkItem>
          <DropdownMenuItem
            onClick={() => {
              setTheme(nextTheme);
              closeSheet();
            }}
          >
            <SunMoonIcon aria-hidden="true" />
            {nextTheme === "dark" ? "Switch to dark theme" : "Switch to light theme"}
            <DropdownMenuShortcut>
              <Keys keys={appKeys.theme.keys[0]} joined />
            </DropdownMenuShortcut>
          </DropdownMenuItem>
          {/* A phone has no keys to show. */}
          {!isMobile && (
            <DropdownMenuItem onClick={(event) => openKeysPanel(event.currentTarget.ownerDocument.querySelector("[data-workspace-menu]"))}>
              <KeyboardIcon aria-hidden="true" />
              Keyboard shortcuts
              <DropdownMenuShortcut>
                <Keys keys={appKeys.shortcuts.keys[0]} />
              </DropdownMenuShortcut>
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLinkItem render={<Link href="/import" onClick={closeSheet} />}>
            <FolderInputIcon aria-hidden="true" />
            Import a vault
          </DropdownMenuLinkItem>
          <DropdownMenuLinkItem render={<Link href="/export" onClick={closeSheet} />}>
            <FolderOutputIcon aria-hidden="true" />
            Export a vault
          </DropdownMenuLinkItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={signingOut} onClick={() => startSignOut(leave)}>
            <LogOutIcon aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
