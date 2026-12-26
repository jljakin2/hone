"use client"

import * as React from "react"
import { Command as CommandPrimitive } from "cmdk"
import { cn } from "@/lib/utils"

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { DialogOverlay, DialogPortal } from "@/components/ui/dialog"
import {
  InputGroup,
  InputGroupAddon,
} from "@/components/ui/input-group"
import { SearchIcon, CheckIcon } from "lucide-react"

function Command({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<typeof CommandPrimitive> & { variant?: "default" | "inline" | "finder" }) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn(
        "flex size-full flex-col",
        // Inline, it is a field inside another bar and brings no surface of its own.
        variant === "default" && "overflow-hidden rounded-xl! bg-popover p-1 text-popover-foreground",
        // The finder's field, list and foot run edge to edge, parted by lines.
        variant === "finder" && "overflow-hidden bg-popover text-popover-foreground",
        className
      )}
      {...props}
    />
  )
}

// On a phone too it opens in the middle of the screen near the top, clear of
// the keyboard, so it is not the bottom drawer every other dialog becomes.
function CommandDialog({
  title = "Command Palette",
  description = "Search for a command to run...",
  children,
  className,
  finder = false,
  ...props
}: Omit<DialogPrimitive.Root.Props, "children"> & {
  title?: string
  description?: string
  className?: string
  /**
   * For the app's one finder: the page behind it is dimmed and not blurred, it
   * opens and closes at once, since a key does both, and on a phone it is the
   * whole screen, a sheet as tall as the page.
   */
  finder?: boolean
  children: React.ReactNode
}) {
  return (
    <DialogPrimitive.Root {...props}>
      <DialogPortal>
        <DialogOverlay clear={finder} className={cn(finder && "duration-0")} />
        <DialogPrimitive.Popup
          data-slot="dialog-content"
          className={cn(
            "fixed top-[max(1rem,12vh)] left-1/2 z-50 flex w-full max-w-[calc(100%-2rem)] -translate-x-1/2 flex-col overflow-hidden rounded-xl bg-popover text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none transition duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100 data-starting-style:opacity-0 sm:max-w-xl",
            finder &&
              "shadow-lg duration-0 data-ending-style:scale-100 data-starting-style:scale-100 max-md:inset-0 max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-w-none max-md:translate-x-0 max-md:rounded-none max-md:ring-0",
            className
          )}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{description}</DialogPrimitive.Description>
          {children}
        </DialogPrimitive.Popup>
      </DialogPortal>
    </DialogPrimitive.Root>
  )
}

function CommandInput({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input> & { variant?: "default" | "inline" }) {
  return (
    <div data-slot="command-input-wrapper" className={cn(variant === "default" && "p-1 pb-0")}>
      <InputGroup className={cn("h-8! rounded-lg!", // The inline field is the whole control where it stands, so on a phone it is a thumb tall.
        variant === "default" ? "border-input/30 bg-input/30 max-md:h-11!" : "border-transparent bg-transparent max-sm:h-11! dark:bg-transparent", " shadow-none! *:data-[slot=input-group-addon]:ps-2!")}>
        <CommandPrimitive.Input
          data-slot="command-input"
          className={cn(
            // 16px on a phone, so the page does not zoom in on the field.
            "w-full text-base outline-hidden disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
            className
          )}
          {...props}
        />
        <InputGroupAddon>
          <SearchIcon className="size-4 shrink-0 opacity-50" />
        </InputGroupAddon>
      </InputGroup>
    </div>
  )
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        "no-scrollbar max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none",
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn("py-6 text-center text-sm", className)}
      {...props}
    />
  )
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        "overflow-hidden p-1 text-foreground **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      data-slot="command-separator"
      className={cn("-mx-1 h-px bg-border", className)}
      {...props}
    />
  )
}

function CommandItem({
  className,
  children,
  quiet = false,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item> & {
  /** For a row that is not a thing or a command, such as the way to the rest of a group. */
  quiet?: boolean
}) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        quiet && "text-muted-foreground",
        "group/command-item relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm max-md:min-h-11 outline-hidden select-none in-data-[slot=dialog-content]:rounded-lg! data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-muted data-[selected=true]:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[selected=true]:*:[svg]:text-foreground",
        className
      )}
      {...props}
    >
      {children}
      <CheckIcon className="ms-auto opacity-0 group-has-data-[slot=command-shortcut]/command-item:hidden group-data-[checked=true]/command-item:opacity-100" />
    </CommandPrimitive.Item>
  )
}

function CommandShortcut({
  className,
  fact = false,
  ...props
}: React.ComponentProps<"span"> & {
  /** Words in place of keys: what the row's thing is, said quietly at its right end. */
  fact?: boolean
}) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        "ms-auto text-xs text-muted-foreground",
        fact ? "truncate leading-5" : "tracking-widest group-data-[selected=true]/command-item:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
}
