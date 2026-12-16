"use client";

import { MonitorIcon, MoonIcon, SunIcon, SunMoonIcon } from "lucide-react";
import { useTheme } from "next-themes";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";

const choices = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "System", icon: MonitorIcon },
] as const;

/**
 * Light, Dark or System, for this device. The choice lives in the browser,
 * not the account, and System follows the device as it changes.
 */
export function ThemeMenu() {
  const { theme, setTheme } = useTheme();
  const { isMobile, state, setOpenMobile } = useSidebar();

  return (
    <DropdownMenu>
      <SidebarMenuButton render={<DropdownMenuTrigger />} tooltip="Theme" variant="muted">
        {/* The same icon whatever the choice, so the server and the browser agree on it. */}
        <SunMoonIcon aria-hidden="true" strokeWidth={1.5} />
        <span>Theme</span>
      </SidebarMenuButton>
      <DropdownMenuContent side={isMobile || state === "expanded" ? "top" : "right"} align="start" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Theme on this device</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={theme} onValueChange={(value: string) => {
              setTheme(value);
              // On a phone the sheet closes once the writer has picked, as it does for a section.
              if (isMobile) setOpenMobile(false);
            }}>
            {choices.map(({ value, label, icon: Icon }) => (
              <DropdownMenuRadioItem key={value} value={value} closeOnClick>
                <Icon aria-hidden="true" strokeWidth={1.5} />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
