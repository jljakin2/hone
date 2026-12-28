"use client"

import * as React from "react"
import { Menu as MenuPrimitive } from "@base-ui/react/menu"
import { cn } from "@/lib/utils"

import { CheckIcon, ChevronRightIcon } from "lucide-react"

import {
  MenuDrawer,
  SheetProvider,
  SheetHandle,
  sheetPopupClass,
  sheetPositionerClass,
  sheetScrollClass,
  useSheet,
  useSheetContext,
} from "@/components/ui/drawer"

// The parts of shadcn's base-nova dropdown-menu that Hone uses, on Base UI's
// Menu. The item, link, separator and sub-menu parts were written by hand in
// the same style: the registry was out of reach when they were needed.
//
// The one menu pattern (decision 0045), for the workspace menu, a row's menu,
// a filter, a sort and a page's menu alike: 224px wide unless it says
// otherwise; items 32px tall (44px in a phone's drawer); a 16px icon where it
// helps the eye find the item; the item's key at the right; groups parted by a
// separator; what destroys last, alone, in the destructive colour. Closing
// puts the cursor back on what opened it.

// A row the height and inset of a command list's, its icon quieter than its
// word. A destructive row is in the destructive colour, icon and all.
const itemClass =
  "relative flex h-control cursor-default items-center gap-step-2 rounded-md px-step-2 text-ui outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-[variant=destructive]:text-destructive data-[variant=destructive]:data-highlighted:bg-destructive/10 data-[variant=destructive]:data-highlighted:text-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg]:stroke-[1.5] [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground data-[variant=destructive]:[&_svg]:text-destructive"

// On a phone the menu, and each sub-menu, opens as a drawer from the bottom.
function DropdownMenu({ open, defaultOpen, onOpenChange, modal, ...props }: MenuPrimitive.Root.Props) {
  const { root, sheet } = useSheet({ open, defaultOpen, onOpenChange })
  return (
    <SheetProvider value={sheet}>
      <MenuPrimitive.Root {...props} {...root} modal={sheet.phone ? false : modal} />
    </SheetProvider>
  )
}

function DropdownMenuTrigger({ ...props }: MenuPrimitive.Trigger.Props) {
  return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />
}

function DropdownMenuContent({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  align = "start",
  alignOffset = 0,
  anchor,
  ...props
}: MenuPrimitive.Popup.Props &
  Pick<MenuPrimitive.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset" | "anchor">) {
  const { phone } = useSheetContext()
  return (
    <MenuDrawer>
      {(container) => (
        <MenuPrimitive.Portal container={container}>
          <MenuPrimitive.Positioner
            side={side}
            sideOffset={sideOffset}
            align={align}
            alignOffset={alignOffset}
            anchor={anchor}
            className={phone ? sheetPositionerClass : "isolate z-50 outline-none"}
          >
            <MenuPrimitive.Popup
              data-slot="dropdown-menu-content"
              className={
                phone
                  ? sheetPopupClass
                  : cn(
                      "bg-popover text-popover-foreground data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 motion-reduce:data-open:zoom-in-100 motion-reduce:data-closed:zoom-out-100 motion-reduce:data-[side=bottom]:slide-in-from-top-0 motion-reduce:data-[side=top]:slide-in-from-bottom-0 ring-foreground/10 w-56 rounded-lg p-step-1 shadow-md ring-1 duration-100 relative isolate z-50 max-h-(--available-height) origin-(--transform-origin) overflow-x-hidden overflow-y-auto outline-none",
                      className
                    )
              }
              {...props}
            >
              {phone ? (
                <>
                  <SheetHandle />
                  <div className={sheetScrollClass}>{children}</div>
                </>
              ) : (
                children
              )}
            </MenuPrimitive.Popup>
          </MenuPrimitive.Positioner>
        </MenuPrimitive.Portal>
      )}
    </MenuDrawer>
  )
}

function DropdownMenuGroup({ ...props }: MenuPrimitive.Group.Props) {
  return <MenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />
}

function DropdownMenuLabel({ className, ...props }: MenuPrimitive.GroupLabel.Props) {
  return (
    <MenuPrimitive.GroupLabel
      data-slot="dropdown-menu-label"
      className={cn("flex h-heading items-center px-step-2 text-caption text-muted-foreground", className)}
      {...props}
    />
  )
}

function DropdownMenuRadioGroup({ ...props }: MenuPrimitive.RadioGroup.Props) {
  return <MenuPrimitive.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />
}

function DropdownMenuRadioItem({ className, children, ...props }: MenuPrimitive.RadioItem.Props) {
  return (
    <MenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(
        itemClass,
        "pe-step-6",
        className
      )}
      {...props}
    >
      {children}
      <span className="pointer-events-none absolute inset-e-2 flex size-4 items-center justify-center">
        <MenuPrimitive.RadioItemIndicator>
          <CheckIcon className="text-foreground" />
        </MenuPrimitive.RadioItemIndicator>
      </span>
    </MenuPrimitive.RadioItem>
  )
}

/** One of several that can each be on or off. The menu stays open for the next. */
function DropdownMenuCheckboxItem({ className, children, ...props }: MenuPrimitive.CheckboxItem.Props) {
  return (
    <MenuPrimitive.CheckboxItem data-slot="dropdown-menu-checkbox-item" className={cn(itemClass, "pe-step-6", className)} {...props}>
      {children}
      <span className="pointer-events-none absolute inset-e-2 flex size-4 items-center justify-center">
        <MenuPrimitive.CheckboxItemIndicator>
          <CheckIcon className="text-foreground" />
        </MenuPrimitive.CheckboxItemIndicator>
      </span>
    </MenuPrimitive.CheckboxItem>
  )
}

function DropdownMenuItem({
  className,
  variant = "default",
  ...props
}: MenuPrimitive.Item.Props & { variant?: "default" | "destructive" }) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-variant={variant}
      className={cn(itemClass, className)}
      {...props}
    />
  )
}

/** An item's key, at its right edge. */
function DropdownMenuShortcut({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn("ms-auto ps-step-4 text-caption text-muted-foreground pointer-coarse:hidden", className)}
      {...props}
    />
  )
}

/** What an item is set to, quietly at its right edge, before a submenu's arrow. */
function DropdownMenuValue({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-value"
      className={cn("ms-auto max-w-32 truncate ps-step-4 text-muted-foreground", className)}
      {...props}
    />
  )
}

/** An item that goes to another page. Pass the router's link as `render`. */
function DropdownMenuLinkItem({ className, closeOnClick = true, ...props }: MenuPrimitive.LinkItem.Props) {
  return (
    <MenuPrimitive.LinkItem
      data-slot="dropdown-menu-link-item"
      closeOnClick={closeOnClick}
      className={cn(itemClass, className)}
      {...props}
    />
  )
}

function DropdownMenuSeparator({ className, ...props }: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn("bg-border -mx-step-1 my-step-1 h-px", className)}
      {...props}
    />
  )
}

function DropdownMenuSub({ open, defaultOpen, onOpenChange, ...props }: MenuPrimitive.SubmenuRoot.Props) {
  const { root, sheet } = useSheet({ open, defaultOpen, onOpenChange })
  return (
    <SheetProvider value={sheet}>
      <MenuPrimitive.SubmenuRoot {...props} {...root} />
    </SheetProvider>
  )
}

function DropdownMenuSubTrigger({ className, children, ...props }: MenuPrimitive.SubmenuTrigger.Props) {
  return (
    <MenuPrimitive.SubmenuTrigger
      data-slot="dropdown-menu-sub-trigger"
      className={cn(itemClass, "data-popup-open:bg-accent data-popup-open:text-accent-foreground", className)}
      {...props}
    >
      {children}
      <ChevronRightIcon aria-hidden="true" className="ms-auto [[data-slot=dropdown-menu-value]+&]:ms-0" />
    </MenuPrimitive.SubmenuTrigger>
  )
}

function DropdownMenuSubContent({
  side = "right",
  sideOffset = 0,
  align = "start",
  alignOffset = -3,
  ...props
}: React.ComponentProps<typeof DropdownMenuContent>) {
  return (
    <DropdownMenuContent
      data-slot="dropdown-menu-sub-content"
      side={side}
      sideOffset={sideOffset}
      align={align}
      alignOffset={alignOffset}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuValue,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
}
