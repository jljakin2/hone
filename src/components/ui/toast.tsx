"use client"

import * as React from "react"
import { Toast as ToastPrimitive } from "@base-ui/react/toast"
import { cn } from "cn"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

// The parts of shadcn's base-nova toast that Hone uses, on Base UI's Toast:
// a short message that leaves by itself, with one action, such as Undo. The
// type icons are left out; nothing here uses them yet.

const toast = ToastPrimitive.createToastManager()

// The stack sits where it is put: at the foot of the column it belongs to,
// held at the bottom of the screen while the page scrolls under it, and over
// a sheet or drawer open on the page, so its Undo can always be pressed. On a
// phone it stands clear of the home indicator, of the dock and of the
// keyboard (`--foot-room`, in globals.css): an Undo is never under any of them.
function ToastViewport({ className, ...props }: ToastPrimitive.Viewport.Props) {
  return (
    <ToastPrimitive.Viewport
      data-slot="toast-viewport"
      className={cn(
        "pointer-events-none sticky bottom-[calc(max(--spacing(4),var(--safe-bottom))+var(--foot-room))] z-60 mt-auto h-0 w-full max-w-sm outline-none",
        className
      )}
      {...props}
    />
  )
}

function Toast({ className, ...props }: ToastPrimitive.Root.Props) {
  return (
    <ToastPrimitive.Root
      data-slot="toast"
      className={cn(
        "group/toast pointer-events-auto absolute inset-s-0 bottom-0 z-[calc(1000-var(--toast-index))] w-full origin-bottom rounded-xl bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/10 will-change-transform outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50",
        "[--gap:0.75rem] [--height:var(--toast-frontmost-height,var(--toast-height))] [--offset-y:calc(var(--toast-offset-y)*-1+calc(var(--toast-index)*var(--gap)*-1)+var(--toast-swipe-movement-y))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] [--shrink:calc(1-var(--scale))]",
        "h-(--height) [transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--peek))-(var(--shrink)*var(--height))))_scale(var(--scale))] [transition:transform_var(--pace)_var(--ease-land),opacity_var(--pace)] motion-reduce:[transition:opacity_var(--pace)] by-key:[transition:opacity_var(--pace)]",
        // On its way out it is only a picture.
        "data-ending-style:pointer-events-none",
        "after:absolute after:top-full after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
        "data-expanded:h-(--toast-height) data-expanded:[transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]",
        "data-limited:opacity-0 data-starting-style:opacity-0 data-starting-style:[transform:translateY(--spacing(4))]",
        "data-ending-style:opacity-0 [&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:[transform:translateY(--spacing(2))]",
        "data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        // With motion turned down a toast fades in place: no slide, no scale.
        "motion-reduce:[transform:none]! motion-reduce:data-expanded:[transform:translateY(var(--offset-y))]!",
        className
      )}
      {...props}
    />
  )
}

function ToastContent({ className, ...props }: ToastPrimitive.Content.Props) {
  return (
    <ToastPrimitive.Content
      data-slot="toast-content"
      className={cn(
        "flex h-full items-center gap-3 overflow-hidden py-2.5 ps-3.5 pe-2 transition-opacity duration-200 data-behind:opacity-0 data-expanded:opacity-100",
        className
      )}
      {...props}
    />
  )
}

function ToastTitle({ className, ...props }: ToastPrimitive.Title.Props) {
  return (
    <ToastPrimitive.Title
      data-slot="toast-title"
      className={cn("truncate text-sm font-medium", className)}
      {...props}
    />
  )
}

function ToastDescription({ className, ...props }: ToastPrimitive.Description.Props) {
  return (
    <ToastPrimitive.Description
      data-slot="toast-description"
      className={cn("truncate text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

// A toast's buttons are pressed without taking the cursor out of the field the
// writer is in: a phone's keyboard stays up, and Undo leaves the caret where
// the restored words put it. The press is refused; the click still acts.
const keepFocus = (event: React.SyntheticEvent) => event.preventDefault()

function ToastAction({
  className,
  render = <Button variant="outline" size="sm" />,
  ...props
}: ToastPrimitive.Action.Props) {
  // On a phone the action is a full touch target.
  return (
    <ToastPrimitive.Action data-slot="toast-action" render={render} className={cn("shrink-0 max-md:h-11 max-md:px-4", className)} onPointerDown={keepFocus} onMouseDown={keepFocus} {...props} />
  )
}

function ToastClose({
  className,
  render = <Button variant="muted" size="icon-sm" />,
  ...props
}: ToastPrimitive.Close.Props) {
  return (
    <ToastPrimitive.Close
      data-slot="toast-close"
      render={render}
      className={cn("relative shrink-0 after:absolute after:-inset-2 after:content-[''] max-md:size-11", className)}
      onPointerDown={keepFocus}
      onMouseDown={keepFocus}
      {...props}
    >
      <XIcon aria-hidden="true" />
    </ToastPrimitive.Close>
  )
}

// What closing a toast is called: "Dismiss", unless the toast was raised with `data.dismiss`.
function dismissLabel(data: unknown) {
  const said = typeof data === "object" && data !== null && "dismiss" in data ? data.dismiss : undefined
  return typeof said === "string" ? said : "Dismiss"
}

// `apart` lays the toasts out one above the other at all times, each with its
// own action in reach, where the default shows the newest and fans the rest
// out on hover: for a stack whose toasts each hold an Undo.
function ToastList({ apart }: { apart: boolean }) {
  const { toasts } = ToastPrimitive.useToastManager()
  // Past the provider's limit the oldest are kept but not shown: laid apart, the stack says how many.
  const shown = toasts.filter((item) => !item.limited && item.transitionStatus !== "ending")
  const more = toasts.filter((item) => item.limited).length
  // The same as the toasts' own `--gap`.
  const gap = 12
  const list = toasts.map((item) => (
    <Toast
      key={item.id}
      toast={item}
      className={cn(
        apart &&
          "h-(--toast-height) [transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))] motion-reduce:[transform:translateY(var(--offset-y))]!"
      )}
    >
      <ToastContent className={cn(apart && "data-behind:opacity-100")}>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <ToastTitle />
          <ToastDescription />
        </div>
        <ToastAction />
        <ToastClose aria-label={dismissLabel(item.data)} />
      </ToastContent>
    </Toast>
  ))
  if (!apart || more === 0) return list
  return (
    <>
      {list}
      <p
        data-slot="toast-more"
        className="pointer-events-none absolute inset-s-1/2 w-fit -translate-x-1/2 rounded-full bg-popover px-2.5 py-1 text-xs text-muted-foreground tabular-nums shadow-lg ring-1 ring-foreground/10 rtl:translate-x-1/2"
        style={{ bottom: shown.reduce((sum, item) => sum + (item.height ?? 0) + gap, 0) }}
      >
        +{more} more
      </p>
    </>
  )
}

/** Around the part of the app that raises toasts with `toast.add()`. Put a `ToastStack` inside it, where they should show. */
function Toaster({ toastManager = toast, ...props }: ToastPrimitive.Provider.Props) {
  return <ToastPrimitive.Provider toastManager={toastManager} {...props} />
}

/** The toasts, at the foot of the column this is the last thing in. */
function ToastStack({ apart = false, ...props }: ToastPrimitive.Viewport.Props & { apart?: boolean }) {
  return (
    <ToastViewport {...props}>
      <ToastList apart={apart} />
    </ToastViewport>
  )
}

/** The toasts now up, for a part of the page that has to stand clear of them. Inside a `Toaster`. */
const useToasts = () => ToastPrimitive.useToastManager().toasts

/** A stack of toasts of its own, for a `Toaster` that shows them somewhere the shared one is not. */
const createToasts = ToastPrimitive.createToastManager

export { Toaster, ToastStack, createToasts, toast, useToasts }
