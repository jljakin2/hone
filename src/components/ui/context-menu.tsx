"use client"

import * as React from "react"
import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu"

import { SheetProvider, useSheet } from "@/components/ui/drawer"
import { DropdownMenuContent } from "@/components/ui/dropdown-menu"

// shadcn's base-nova context-menu. Base UI's context menu and its menu share
// one set of parts, so the items, groups and sub-menus are the dropdown's: the
// menu at the pointer and the one under a "…" can hold the same thing. On a
// phone, where a held thumb opens it, it is a drawer as every menu is.
//
// A dropdown must not be drawn inside the trigger: Base UI would take it for
// part of this menu.

function ContextMenu({ open, defaultOpen, onOpenChange, ...props }: ContextMenuPrimitive.Root.Props) {
  const { root, sheet } = useSheet({ open, defaultOpen, onOpenChange })
  return (
    <SheetProvider value={sheet}>
      <ContextMenuPrimitive.Root {...props} {...root} />
    </SheetProvider>
  )
}

/** The area a right click, or a held thumb, opens the menu in. */
function ContextMenuTrigger({ ...props }: ContextMenuPrimitive.Trigger.Props) {
  return <ContextMenuPrimitive.Trigger data-slot="context-menu-trigger" {...props} />
}

/** The menu, its corner at the pointer. */
function ContextMenuContent({
  align = "start",
  alignOffset = 4,
  side = "right",
  sideOffset = 0,
  ...props
}: Omit<React.ComponentProps<typeof DropdownMenuContent>, "anchor">) {
  return (
    <DropdownMenuContent
      data-slot="context-menu-content"
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  )
}

export { ContextMenu, ContextMenuContent, ContextMenuTrigger }
