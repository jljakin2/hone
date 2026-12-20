"use client";

import { appKeys } from "@/components/command-menu/app-keys";
import { Keys } from "@/components/command-menu/keys";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** The sidebar's toggle in the top bar, with its key. */
export function SidebarToggle() {
  return (
    <Tooltip>
      <TooltipTrigger render={<SidebarTrigger aria-label="Toggle sidebar" />} />
      <TooltipContent side="bottom">
        Toggle sidebar
        <Keys keys={appKeys.sidebar.keys[0]} />
      </TooltipContent>
    </Tooltip>
  );
}
