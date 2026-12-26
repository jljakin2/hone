"use client"

import * as React from "react"
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer"
import { cn } from "@/lib/utils"

import { useKeyboardInset } from "@/hooks/use-keyboard-inset"
import { isPhone, useIsMobile } from "@/hooks/use-mobile"

type DrawerContextProps = {
  hasSnapPoints: boolean
  modal: DrawerPrimitive.Root.Props["modal"]
  showSwipeHandle: boolean
  swipeDirection: NonNullable<DrawerPrimitive.Root.Props["swipeDirection"]>
}

const DrawerContext = React.createContext<DrawerContextProps | null>(null)

function useDrawer() {
  const context = React.useContext(DrawerContext)

  if (!context) {
    throw new Error("useDrawer must be used within a Drawer.")
  }

  return context
}

function Drawer({
  modal = true,
  showSwipeHandle = false,
  snapPoints,
  swipeDirection = "down",
  ...props
}: DrawerPrimitive.Root.Props & {
  showSwipeHandle?: boolean
}) {
  const hasSnapPoints = snapPoints != null && snapPoints.length > 0
  const contextValue = React.useMemo(
    () => ({ hasSnapPoints, modal, showSwipeHandle, swipeDirection }),
    [hasSnapPoints, modal, showSwipeHandle, swipeDirection]
  )

  return (
    <DrawerContext.Provider value={contextValue}>
      <DrawerPrimitive.Root
        data-slot="drawer"
        modal={modal}
        snapPoints={snapPoints}
        swipeDirection={swipeDirection}
        {...props}
      />
    </DrawerContext.Provider>
  )
}

function DrawerTrigger({ ...props }: DrawerPrimitive.Trigger.Props) {
  return <DrawerPrimitive.Trigger data-slot="drawer-trigger" {...props} />
}

function DrawerPortal({ ...props }: DrawerPrimitive.Portal.Props) {
  return <DrawerPrimitive.Portal data-slot="drawer-portal" {...props} />
}

function DrawerClose({ ...props }: DrawerPrimitive.Close.Props) {
  return <DrawerPrimitive.Close data-slot="drawer-close" {...props} />
}

function DrawerOverlay({
  className,
  ...props
}: DrawerPrimitive.Backdrop.Props) {
  return (
    <DrawerPrimitive.Backdrop
      data-slot="drawer-overlay"
      className={cn(
        "fixed inset-0 z-50 min-h-dvh bg-black/10 opacity-[max(var(--drawer-overlay-min-opacity,0),calc(1-var(--drawer-swipe-progress)))] transition-opacity duration-450 ease-[cubic-bezier(0.32,0.72,0,1)] select-none data-ending-style:pointer-events-none data-ending-style:opacity-0 data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)] data-snap-points:[--drawer-overlay-min-opacity:0.5] data-starting-style:opacity-0 data-swiping:duration-0 supports-[-webkit-touch-callout:none]:absolute motion-reduce:transition-none",
        className
      )}
      {...props}
    />
  )
}

function DrawerSwipeHandle({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-swipe-handle"
      aria-hidden="true"
      className={cn(
        "relative z-10 flex shrink-0 cursor-grab transition-opacity duration-200 group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-[swipe-axis=x]/drawer-popup:h-full group-data-[swipe-axis=x]/drawer-popup:w-3 group-data-[swipe-axis=x]/drawer-popup:items-center group-data-[swipe-axis=y]/drawer-popup:h-3 group-data-[swipe-axis=y]/drawer-popup:w-full group-data-[swipe-axis=y]/drawer-popup:justify-center group-data-[swipe-direction=down]/drawer-popup:items-end group-data-[swipe-direction=left]/drawer-popup:order-last group-data-[swipe-direction=left]/drawer-popup:justify-start group-data-[swipe-direction=right]/drawer-popup:justify-end group-data-[swipe-direction=up]/drawer-popup:order-last group-data-[swipe-direction=up]/drawer-popup:items-start after:block after:shrink-0 after:rounded-full after:bg-muted group-data-[swipe-axis=x]/drawer-popup:after:h-24 group-data-[swipe-axis=x]/drawer-popup:after:w-1 group-data-[swipe-axis=y]/drawer-popup:after:h-1 group-data-[swipe-axis=y]/drawer-popup:after:w-24 active:cursor-grabbing",
        className
      )}
      {...props}
    />
  )
}

/** The portal of the drawer around this one, if any: null while it mounts. */
const OuterDrawerPortal = React.createContext<HTMLElement | null | undefined>(undefined)

// Clipped, not hidden: a hidden box can still be scrolled, and moving the
// cursor to a button that bleeds past the padding scrolled the sheet sideways.
const contentClass =
  "flex min-h-0 min-w-0 flex-1 flex-col overflow-clip overscroll-contain rounded-[inherit] transition-opacity duration-300 ease-[cubic-bezier(0.45,1.005,0,1.005)] select-text group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-swiping/drawer-popup:select-none"

function DrawerContent({
  className,
  children,
  selectable = true,
  onKeyboard = false,
  style,
  ...props
}: DrawerPrimitive.Popup.Props & {
  /** Whether a mouse selects text in it instead of dragging the drawer: not for a menu. */
  selectable?: boolean
  /**
   * For a drawer with a search field: it sits on the phone's keyboard, at a
   * set height, so typing never moves the field or the list.
   */
  onKeyboard?: boolean
}) {
  const keyboard = useKeyboardInset()
  const { hasSnapPoints, modal, showSwipeHandle, swipeDirection } = useDrawer()
  const outer = React.useContext(OuterDrawerPortal)
  const [portal, setPortal] = React.useState<HTMLDivElement | null>(null)
  const swipeAxis =
    swipeDirection === "down" || swipeDirection === "up" ? "y" : "x"

  return (
    // Keeps a field in the drawer, and the drawer, above a phone's keyboard.
    <DrawerPrimitive.VirtualKeyboardProvider>
      {/* A drawer opened from inside another goes beside it, in its portal: in
          the portal of a menu in it, it would fade out with the drawer it covers. */}
      <DrawerPortal data-slot="drawer-portal" ref={setPortal} container={outer}>
        {/* A drawer opened from another shares its dim: the page is not dimmed twice. */}
        {modal === true && outer === undefined && (
          <DrawerOverlay data-snap-points={hasSnapPoints ? "" : undefined} />
        )}
        <DrawerPrimitive.Viewport
          data-slot="drawer-viewport"
          data-modal={modal}
          className="pointer-events-none fixed inset-0 z-50 select-none data-[modal=true]:pointer-events-auto"
        >
          <DrawerPrimitive.Popup
            data-slot="drawer-popup"
            data-swipe-axis={swipeAxis}
            data-snap-points={hasSnapPoints ? "" : undefined}
            className={cn(
              // Base.
              "group/drawer-popup pointer-events-auto fixed z-50 m-(--drawer-inset,0px) flex h-(--drawer-content-height) max-h-(--drawer-content-max-height,none) min-h-0 w-(--drawer-content-width,auto) transform-[translate3d(var(--translate-x,0px),var(--translate-y,0px),0)_scale(var(--stack-scale))] flex-col bg-popover text-sm text-popover-foreground transition-[transform,height,opacity,filter] duration-450 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform outline-none select-none [interpolate-size:allow-keywords] data-[swipe-direction=down]:rounded-t-xl data-[swipe-direction=down]:border-t data-[swipe-direction=left]:rounded-r-xl data-[swipe-direction=left]:border-r data-[swipe-direction=right]:rounded-l-xl data-[swipe-direction=right]:border-l data-[swipe-direction=up]:rounded-b-xl data-[swipe-direction=up]:border-b",
              // Nested. A drawer from the side steps off the screen for one that opens from it at the foot.
              "data-nested-drawer-open:overflow-hidden data-[swipe-axis=x]:data-nested-drawer-open:transform-(--closed-transform)",
              // Bleed.
              "after:pointer-events-none after:absolute after:bg-(--drawer-bleed-background,var(--color-popover)) data-[swipe-axis=x]:after:inset-y-0 data-[swipe-axis=x]:after:w-(--bleed) data-[swipe-axis=y]:after:inset-x-0 data-[swipe-axis=y]:after:h-(--bleed) data-[swipe-direction=down]:after:top-full data-[swipe-direction=left]:after:right-full data-[swipe-direction=right]:after:left-full data-[swipe-direction=up]:after:bottom-full",
              // Sizing.
              "[--drawer-content-height:var(--drawer-height,auto)] data-[swipe-axis=x]:[--drawer-content-width:75%] data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-6rem)] data-[swipe-axis=y]:data-snap-points:[--drawer-content-height:100dvh] data-[swipe-axis=x]:sm:[--drawer-content-width:24rem]",
              // Stack. There is never a sheet on a sheet: a drawer opened from
              // another takes its place. The one behind keeps no edge showing
              // (no peek, no step back) and takes the front one's height, so
              // the eye sees one sheet whose inside changed, and the first is
              // there again when the second is swiped away.
              "[--bleed:3rem] [--peek:0rem] [--stack-height:var(--drawer-frontmost-height,var(--drawer-height,0px))] [--stack-peek-offset:max(0px,calc((var(--nested-drawers)-var(--stack-progress))*var(--peek)))] [--stack-progress:clamp(0,var(--drawer-swipe-progress),1)] [--stack-scale-base:max(0,calc(1-(var(--nested-drawers)*var(--stack-step))))] [--stack-scale:clamp(0,calc(var(--stack-scale-base)+(var(--stack-step)*var(--stack-progress))),1)] [--stack-shrink:calc(1-var(--stack-scale))] [--stack-step:0]",
              // Transitions.
              "data-ending-style:transform-(--closed-transform) data-ending-style:opacity-[0.9999] data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)] data-nested-drawer-swiping:duration-0 data-ending-style:data-nested-drawer-swiping:duration-[calc(var(--drawer-swipe-strength)*400ms)] data-starting-style:transform-(--closed-transform) data-swiping:duration-0 data-ending-style:data-swiping:duration-[calc(var(--drawer-swipe-strength)*400ms)]",
              "motion-reduce:transition-none",
              // Axis: y.
              "data-[swipe-axis=y]:inset-x-0 data-[swipe-axis=y]:data-nested-drawer-open:h-(--stack-height)",
              // Axis: x.
              "data-[swipe-axis=x]:inset-y-0 data-[swipe-axis=x]:flex-row",
              // Direction: down.
              "data-[swipe-direction=down]:bottom-0 data-[swipe-direction=down]:origin-bottom data-[swipe-direction=down]:[--closed-transform:translate3d(0,calc(100%+var(--drawer-inset,0px)+2px),0)] data-[swipe-direction=down]:[--translate-y:calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)-var(--stack-peek-offset)-(var(--stack-shrink)*var(--stack-height)))]",
              // Direction: up.
              "data-[swipe-direction=up]:top-0 data-[swipe-direction=up]:origin-top data-[swipe-direction=up]:[--closed-transform:translate3d(0,calc(-100%-var(--drawer-inset,0px)-2px),0)] data-[swipe-direction=up]:[--translate-y:calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)+var(--stack-peek-offset)+(var(--stack-shrink)*var(--stack-height)))]",
              // Direction: left.
              "data-[swipe-direction=left]:left-0 data-[swipe-direction=left]:origin-left data-[swipe-direction=left]:[--closed-transform:translate3d(calc(-100%-var(--drawer-inset,0px)-2px),0,0)] data-[swipe-direction=left]:[--translate-x:calc(var(--drawer-swipe-movement-x)+var(--stack-peek-offset)+(var(--stack-shrink)*100%))]",
              // Direction: right.
              "data-[swipe-direction=right]:right-0 data-[swipe-direction=right]:origin-right data-[swipe-direction=right]:[--closed-transform:translate3d(calc(100%+var(--drawer-inset,0px)+2px),0,0)] data-[swipe-direction=right]:[--translate-x:calc(var(--drawer-swipe-movement-x)-var(--stack-peek-offset)-(var(--stack-shrink)*100%))]",
              onKeyboard &&
                "bottom-(--keyboard-inset)! [--drawer-content-height:calc(100dvh-6rem-var(--keyboard-inset))]! max-h-none!",
              className
            )}
            style={
              onKeyboard
                ? ({ ...(typeof style === "object" ? style : null), "--keyboard-inset": `${keyboard}px` } as React.CSSProperties)
                : style
            }
            {...props}
          >
            {showSwipeHandle && <DrawerSwipeHandle />}
            <OuterDrawerPortal.Provider value={portal}>
              {selectable ? (
                <DrawerPrimitive.Content data-slot="drawer-content" className={contentClass}>
                  {children}
                </DrawerPrimitive.Content>
              ) : (
                <div data-slot="drawer-content" className={contentClass}>
                  {children}
                </div>
              )}
            </OuterDrawerPortal.Provider>
          </DrawerPrimitive.Popup>
        </DrawerPrimitive.Viewport>
      </DrawerPortal>
    </DrawerPrimitive.VirtualKeyboardProvider>
  )
}

function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-header"
      className={cn(
        "flex shrink-0 flex-col gap-0.5 p-4 pb-0 group-data-[swipe-axis=y]/drawer-popup:text-center md:gap-0.5 md:text-start",
        className
      )}
      {...props}
    />
  )
}

function DrawerFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-footer"
      className={cn("mt-auto flex shrink-0 flex-col gap-2 p-4 pt-0", className)}
      {...props}
    />
  )
}

function DrawerTitle({ className, ...props }: DrawerPrimitive.Title.Props) {
  return (
    <DrawerPrimitive.Title
      data-slot="drawer-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className
      )}
      {...props}
    />
  )
}

function DrawerDescription({
  className,
  ...props
}: DrawerPrimitive.Description.Props) {
  return (
    <DrawerPrimitive.Description
      data-slot="drawer-description"
      className={cn("text-sm text-balance text-muted-foreground", className)}
      {...props}
    />
  )
}

// On a phone, every menu and dialog opens as this drawer from the bottom of
// the screen (decision 0021). The parts below are what the menu and dialog
// components share to do it.

/**
 * Whether something opens as a drawer. Read from the window the moment it
 * opens, since the first render after load still answers "computer", and
 * kept until it closes: a window that changes size never swaps an open menu
 * or dialog for the other kind, which would throw away what is in it.
 */
function usePhoneWhileOpen(open: boolean) {
  const isMobile = useIsMobile()
  const [seen, setSeen] = React.useState({ open: false, phone: false })
  if (seen.open !== open) {
    const next = { open, phone: open ? isPhone() : isMobile }
    setSeen(next)
    return next.phone
  }
  return open ? seen.phone : isMobile
}

/** What a menu's popup needs to know to open in a drawer. */
type Sheet = {
  phone: boolean
  /** Whether the drawer shows: it starts to slide away before the menu closes. */
  open: boolean
  /** Asks the menu to close, as a swipe down, a tap outside or Escape does. */
  close: () => void
  /** The drawer has slid away: the menu closes now, so it never empties on the way. */
  closed: () => void
}

const SheetContext = React.createContext<Sheet>({
  phone: false,
  open: false,
  close: () => {},
  closed: () => {},
})

type OpenProps<Details> = {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean, details: Details) => void
}

/**
 * The open state of a menu, select or combobox that becomes a drawer on a
 * phone. Spread the result's `root` on the Base UI root and put `sheet` in
 * `SheetProvider` around its parts. On a phone the root should not be modal:
 * the drawer holds the page still and keeps focus in, and the menu's own
 * backdrop would cover the drawer.
 */
function useSheet<Details>({ open: openProp, defaultOpen = false, onOpenChange }: OpenProps<Details>) {
  const [own, setOwn] = React.useState(defaultOpen)
  const open = openProp ?? own
  const phone = usePhoneWhileOpen(open)
  const [closing, setClosing] = React.useState<{ details: Details } | null>(null)
  const actionsRef = React.useRef<{ close: () => void; unmount: () => void } | null>(null)

  function change(next: boolean, details: Details) {
    if (!next && phone && open) {
      setClosing({ details })
      return
    }
    setClosing(null)
    onOpenChange?.(next, details)
    setOwn(next)
  }

  const sheet: Sheet = {
    phone,
    open: open && !closing,
    close: () => actionsRef.current?.close(),
    closed: () => {
      if (!closing) return
      setClosing(null)
      onOpenChange?.(false, closing.details)
      setOwn(false)
    },
  }
  return { root: { open, onOpenChange: change, actionsRef }, sheet }
}

const SheetProvider = SheetContext.Provider

function useSheetContext() {
  return React.useContext(SheetContext)
}

/**
 * Where a menu's popup goes. On a computer, the page, as before: `children`
 * gets no container. On a phone, a drawer: `children` gets the drawer to
 * portal into, once it is there.
 */
function MenuDrawer({
  search = false,
  children,
}: {
  /**
   * Whether the menu has a search field: its drawer then sits on the
   * keyboard, at a set height, so typing never moves the field or the list.
   */
  search?: boolean
  children: (container: HTMLElement | null | undefined) => React.ReactNode
}) {
  const sheet = useSheetContext()
  const [host, setHost] = React.useState<HTMLElement | null>(null)
  const name = useOpenerName(host)
  if (!sheet.phone) return children(undefined)
  return (
    <Drawer
      open={sheet.open}
      onOpenChange={(next) => {
        if (!next) sheet.close()
      }}
      onOpenChangeComplete={(next) => {
        if (!next) sheet.closed()
      }}
    >
      {/* A dialog named as its opener is; the menu inside keeps its own role and focus. */}
      <DrawerContent
        {...name}
        initialFocus={false}
        finalFocus={false}
        selectable={false}
        onKeyboard={search}
        // A mouse press in a menu's drawer is held by the drawer, which
        // watches for a drag, so the click lands on the drawer and not on the
        // item under the pointer. Pass it on. A finger's tap needs no help.
        onClick={(event) => {
          if (event.target !== event.currentTarget) return
          document
            .elementFromPoint(event.clientX, event.clientY)
            ?.closest<HTMLElement>("[role^='menuitem']")
            ?.click()
        }}
      >
        {/* Its portal's wrapper passes the drawer's height down, so the list scrolls in it. */}
        <div ref={setHost} className="flex min-h-0 flex-1 flex-col *:flex *:min-h-0 *:flex-1 *:flex-col" />
        {/* Rendered here, not beside the drawer, so a drag on the menu reaches the drawer. */}
        {children(host)}
      </DrawerContent>
    </Drawer>
  )
}

/**
 * The name of the menu in `host`, as its opener has it: found through the
 * opener's aria-controls, and given as the opener's own labelling.
 */
function useOpenerName(host: HTMLElement | null) {
  const [name, setName] = React.useState<{ "aria-label"?: string; "aria-labelledby"?: string }>({})
  React.useEffect(() => {
    if (!host) return
    const openerOf = (element: Element) => document.querySelector(`[aria-controls~="${CSS.escape(element.id)}"]`)
    const find = () => {
      const menu = [...host.querySelectorAll("[id]")].find(openerOf)
      const opener = menu && openerOf(menu)
      if (!opener) return
      const labelledBy = opener.getAttribute("aria-labelledby")
      const label = opener.getAttribute("aria-label") ?? (opener as HTMLButtonElement).labels?.[0]?.textContent
      const next = labelledBy ? { "aria-labelledby": labelledBy } : label ? { "aria-label": label } : { "aria-labelledby": opener.id }
      setName((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next))
    }
    find()
    const observer = new MutationObserver(find)
    observer.observe(host, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [host])
  return name
}

// A menu's positioner and popup in the drawer: filling it, not placed by the
// anchor, with rows big enough for a thumb and nothing wider than the screen.
// The popup holds the handle (and a combobox's field) still; only the part
// in sheetScrollClass scrolls. All of it is the popup, so a drag from
// anywhere in the drawer is a drag on the menu, not a press outside it.
const sheetPositionerClass = "static! transform-none! flex min-h-0 flex-1 flex-col outline-none"
const sheetPopupClass =
  "flex min-h-0 flex-1 flex-col overflow-hidden px-2 text-base text-popover-foreground outline-none [&_[data-slot$=-item]]:min-h-11 [&_[data-slot$=-item]]:ps-3 [&_[data-slot$=-item]]:text-base [&_[data-slot$=sub-trigger]]:min-h-11 [&_[data-slot$=sub-trigger]]:ps-3 [&_[data-slot$=sub-trigger]]:text-base"
const sheetScrollClass =
  "min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pb-[max(--spacing(2),env(safe-area-inset-bottom))]"

/** The drawer's handle, at the top of a menu's popup. */
function SheetHandle() {
  return (
    <div className="flex h-6 shrink-0 items-center">
      <DrawerSwipeHandle />
    </div>
  )
}

export {
  Drawer,
  DrawerPortal,
  DrawerOverlay,
  DrawerSwipeHandle,
  DrawerTrigger,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
  MenuDrawer,
  SheetHandle,
  SheetProvider,
  sheetPopupClass,
  sheetPositionerClass,
  sheetScrollClass,
  usePhoneWhileOpen,
  useSheet,
  useSheetContext,
}
