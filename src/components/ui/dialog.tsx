"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"
import { Drawer, DrawerClose, DrawerContent, usePhoneWhileOpen } from "@/components/ui/drawer"
import { useKeyboardInset } from "@/hooks/use-keyboard-inset"
import { XIcon } from "lucide-react"

const PhoneContext = React.createContext(false)

// On a phone a dialog opens as a drawer from the bottom. Which one it is is
// settled as it opens and kept until it closes (see usePhoneWhileOpen).
function Dialog({ open: openProp, defaultOpen = false, onOpenChange, handle, children, ...props }: DialogPrimitive.Root.Props) {
  const [own, setOwn] = React.useState(defaultOpen)
  const open = openProp ?? own
  const phone = usePhoneWhileOpen(open)
  const change = (next: boolean, details: DialogPrimitive.Root.ChangeEventDetails) => {
    onOpenChange?.(next, details)
    if (!details.isCanceled) setOwn(next)
  }
  return (
    <PhoneContext.Provider value={phone}>
      {phone ? (
        <Drawer
          data-slot="dialog"
          showSwipeHandle
          {...props}
          open={open}
          // A drawer also closes on a swipe, a reason a dialog's type does not list.
          onOpenChange={(next, details) => change(next, details as DialogPrimitive.Root.ChangeEventDetails)}
        >
          {children as React.ReactNode}
        </Drawer>
      ) : (
        <DialogPrimitive.Root data-slot="dialog" handle={handle} {...props} open={open} onOpenChange={change}>
          {children}
        </DialogPrimitive.Root>
      )}
    </PhoneContext.Provider>
  )
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  clear = false,
  ...props
}: DialogPrimitive.Backdrop.Props & {
  /** Dims the page without blurring it, as a drawer does: for a finder, which the writer reads the page beside. */
  clear?: boolean
}) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-foreground/10 transition-opacity duration-100 data-ending-style:opacity-0 data-starting-style:opacity-0",
        !clear && "supports-backdrop-filter:backdrop-blur-xs",
        className
      )}
      {...props}
    />
  )
}

const dialogContentVariants = cva(
  "fixed z-50 grid w-full bg-popover text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none transition duration-100 data-ending-style:opacity-0 data-starting-style:opacity-0",
  {
    variants: {
      variant: {
        default:
          "top-1/2 left-1/2 max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl p-4 data-ending-style:scale-95 data-starting-style:scale-95 motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100 sm:max-w-sm",
        // Quick entry: near the top of the screen. A phone has the drawer.
        quick:
          "top-[12vh] left-1/2 max-w-[calc(100%-2rem)] -translate-x-1/2 gap-3 rounded-xl p-4 data-ending-style:scale-95 data-starting-style:scale-95 motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100 sm:max-w-150",
        // A finder: a search field over a long list that scrolls inside it, with a foot. No padding of its own.
        finder:
          "top-[10vh] left-1/2 h-[min(40rem,80vh)] max-w-[calc(100%-2rem)] -translate-x-1/2 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-xl p-0 data-ending-style:scale-95 data-starting-style:scale-95 motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100 sm:max-w-180",
        // A finder with nothing under its list: as tall as what it has found, up to a finder's height.
        palette:
          "top-[10vh] left-1/2 max-h-[min(40rem,80vh)] max-w-[calc(100%-2rem)] -translate-x-1/2 grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-xl p-0 data-ending-style:scale-95 data-starting-style:scale-95 motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100 sm:max-w-180",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

// className and style take plain values only: a function would be written
// against a dialog's state, and on a phone this is a drawer.
function DialogContent({
  className,
  children,
  variant,
  showCloseButton = true,
  ...props
}: Omit<DialogPrimitive.Popup.Props, "className" | "style" | "render"> &
  VariantProps<typeof dialogContentVariants> & {
    className?: string
    style?: React.CSSProperties
    showCloseButton?: boolean
  }) {
  const phone = React.useContext(PhoneContext)
  if (phone) {
    return (
      <PhoneDialogContent variant={variant} showCloseButton={showCloseButton} className={className} {...props}>
        {children}
      </PhoneDialogContent>
    )
  }
  return (
    <DialogPortal>
      <DialogOverlay clear={variant === "finder" || variant === "palette"} />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(dialogContentVariants({ variant }), className)}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-2 inset-e-2"
                size="icon-sm"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

/**
 * A dialog on a phone: a drawer that sits on the keyboard, shrinking as it
 * opens, so its foot stays in sight above it.
 */
function PhoneDialogContent({
  className,
  children,
  variant,
  showCloseButton,
  style,
  ...props
}: React.ComponentProps<typeof DialogContent>) {
  const keyboard = useKeyboardInset()
  return (
    <DrawerContent
      className={cn(
        "px-3 pb-[max(--spacing(3),env(safe-area-inset-bottom))] [&>[data-slot=drawer-content]]:gap-3",
        "bottom-(--keyboard-inset)! max-h-[calc(100dvh-6rem-var(--keyboard-inset))]!",
        // Quick entry: nearly the whole screen, to write in.
        variant === "quick" && "[--drawer-content-height:calc(100dvh-2rem-var(--keyboard-inset))]! max-h-none!",
        // A finder: all the screen under the page's bar, which stays whole above it.
        (variant === "finder" || variant === "palette") &&
          "[--drawer-content-height:calc(100dvh-3.5rem-var(--keyboard-inset))]! max-h-none!",
        className
      )}
      style={{ "--keyboard-inset": `${keyboard}px`, ...style } as React.CSSProperties}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DrawerClose
          data-slot="dialog-close"
          // 44px, for a thumb.
          render={<Button variant="ghost" className="absolute top-1 inset-e-1 size-11" size="icon-sm" />}
        >
          <XIcon />
          <span className="sr-only">Close</span>
        </DrawerClose>
      )}
    </DrawerContent>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("font-heading text-base leading-none font-medium", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
