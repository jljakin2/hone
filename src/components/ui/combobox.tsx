"use client"

import * as React from "react"
import { Combobox as ComboboxPrimitive } from "@base-ui/react"
import { cn } from "@/lib/utils"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react"

import {
  MenuDrawer,
  SheetHandle,
  SheetProvider,
  sheetPopupClass,
  sheetPositionerClass,
  useSheet,
  useSheetContext,
} from "@/components/ui/drawer"

// On a phone the list opens as a drawer from the bottom, with the one search
// field fixed at its top and only the list scrolling under it. The field in
// the page becomes a combobox that opens it and shows what was typed there.

/** What the field in the page says about itself, for the drawer's field to say too. */
type FieldProps = Pick<
  ComboboxPrimitive.Input.Props,
  "placeholder" | "aria-label" | "aria-labelledby" | "aria-describedby"
>

function fieldStore() {
  let field: FieldProps = {}
  const listeners = new Set<() => void>()
  return {
    get: () => field,
    set(next: FieldProps) {
      field = next
      listeners.forEach((listener) => listener())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

const ComboboxPhoneContext = React.createContext<{
  typed: string
  field: ReturnType<typeof fieldStore>
} | null>(null)

function Combobox<Value, Multiple extends boolean | undefined = false, Item = Value>({
  open,
  defaultOpen,
  onOpenChange,
  inputValue,
  defaultInputValue,
  onInputValueChange,
  ...props
}: ComboboxPrimitive.Root.Props<Value, Multiple, Item>) {
  const { root, sheet } = useSheet({ open, defaultOpen, onOpenChange })
  const [ownTyped, setOwnTyped] = React.useState(defaultInputValue ?? "")
  const [field] = React.useState(fieldStore)
  const typed = String(inputValue ?? ownTyped)
  const phoneContext = React.useMemo(() => ({ typed, field }), [typed, field])
  return (
    <SheetProvider value={sheet}>
      <ComboboxPhoneContext.Provider value={phoneContext}>
        <ComboboxPrimitive.Root
          {...props}
          {...root}
          inputValue={typed}
          onInputValueChange={(next, details) => {
            // Base UI empties a field inside the popup once it has closed, so
            // the next open starts blank. On a phone what was typed stays.
            if (sheet.phone && !sheet.open && details.reason === "input-clear") return
            setOwnTyped(next)
            onInputValueChange?.(next, details)
          }}
        />
      </ComboboxPhoneContext.Provider>
    </SheetProvider>
  )
}

/**
 * On a phone, the field in the page: a button that opens the drawer, showing
 * what was typed or the placeholder. It passes its name and placeholder to
 * the drawer's field.
 */
function PhoneField({
  id,
  placeholder,
  disabled,
  className,
  "aria-label": label,
  "aria-labelledby": labelledBy,
  "aria-describedby": describedBy,
}: FieldProps & { id?: string; disabled?: boolean; className?: string }) {
  const { typed, field } = React.useContext(ComboboxPhoneContext)!
  const trigger = React.useRef<HTMLButtonElement>(null)
  React.useLayoutEffect(() => {
    field.set({
      placeholder,
      // A field named by a <label> passes the label's words on.
      "aria-label": label ?? (labelledBy ? undefined : trigger.current?.labels?.[0]?.textContent ?? undefined),
      "aria-labelledby": labelledBy,
      "aria-describedby": describedBy,
    })
  }, [field, placeholder, label, labelledBy, describedBy])
  return (
    <ComboboxPrimitive.Trigger
      ref={trigger}
      id={id}
      // Base UI calls it a button until the first open finds the field in the popup.
      role="combobox"
      disabled={disabled}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      data-slot="combobox-phone-field"
      className={cn(
        "flex min-w-0 flex-1 items-center truncate text-start text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 rounded-md",
        className
      )}
    >
      {typed || <span className="truncate text-muted-foreground">{placeholder}</span>}
    </ComboboxPrimitive.Trigger>
  )
}

/** The drawer's search field, fixed at its top. */
function PhoneSearch({ placeholder }: { placeholder?: string }) {
  const { field } = React.useContext(ComboboxPhoneContext)!
  const props = React.useSyncExternalStore(field.subscribe, field.get, field.get)
  return (
    <InputGroup className="mb-1 h-11 shrink-0">
      <ComboboxPrimitive.Input
        render={<InputGroupInput className="text-base" />}
        {...props}
        placeholder={placeholder ?? props.placeholder}
      />
    </InputGroup>
  )
}

function ComboboxValue({ ...props }: ComboboxPrimitive.Value.Props) {
  return <ComboboxPrimitive.Value data-slot="combobox-value" {...props} />
}

function ComboboxTrigger({
  className,
  children,
  ...props
}: ComboboxPrimitive.Trigger.Props) {
  return (
    <ComboboxPrimitive.Trigger
      data-slot="combobox-trigger"
      className={cn("[&_svg:not([class*='size-'])]:size-4", className)}
      {...props}
    >
      {children}
      <ChevronDownIcon className="text-muted-foreground size-4 pointer-events-none" />
    </ComboboxPrimitive.Trigger>
  )
}

function ComboboxClear({ className, ...props }: ComboboxPrimitive.Clear.Props) {
  return (
    <ComboboxPrimitive.Clear
      data-slot="combobox-clear"
      render={<InputGroupButton variant="ghost" size="icon-xs" />}
      className={cn("", className)}
      {...props}
    >
      <XIcon className="pointer-events-none" />
    </ComboboxPrimitive.Clear>
  )
}

function ComboboxInput({
  className,
  children,
  disabled = false,
  showTrigger = true,
  showClear = false,
  variant,
  ...props
}: ComboboxPrimitive.Input.Props & {
  showTrigger?: boolean
  showClear?: boolean
  variant?: React.ComponentProps<typeof InputGroup>["variant"]
}) {
  const { phone } = useSheetContext()
  if (phone) {
    return (
      <InputGroup variant={variant} className={cn("w-auto", className)}>
        <PhoneField
          id={props.id}
          disabled={disabled}
          placeholder={props.placeholder}
          aria-label={props["aria-label"]}
          aria-labelledby={props["aria-labelledby"]}
          aria-describedby={props["aria-describedby"]}
          className="h-full px-2.5"
        />
        {children}
      </InputGroup>
    )
  }
  return (
    <InputGroup variant={variant} className={cn("w-auto", className)}>
      <ComboboxPrimitive.Input
        render={<InputGroupInput disabled={disabled} />}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        {showTrigger && (
          <InputGroupButton
            size="icon-xs"
            variant="ghost"
            render={<ComboboxTrigger />}
            data-slot="input-group-button"
            className="group-has-data-[slot=combobox-clear]/input-group:hidden data-pressed:bg-transparent"
            disabled={disabled}
          />
        )}
        {showClear && <ComboboxClear disabled={disabled} />}
      </InputGroupAddon>
      {children}
    </InputGroup>
  )
}

function ComboboxContent({
  className,
  children,
  side = "bottom",
  sideOffset = 6,
  align = "start",
  alignOffset = 0,
  anchor,
  searchPlaceholder,
  ...props
}: ComboboxPrimitive.Popup.Props &
  Pick<
    ComboboxPrimitive.Positioner.Props,
    "side" | "align" | "sideOffset" | "alignOffset" | "anchor"
  > & {
    /** On a phone, what the drawer's search field shows while empty, if not the page field's placeholder. */
    searchPlaceholder?: string
  }) {
  const { phone } = useSheetContext()
  return (
    <MenuDrawer search>
      {(container) => (
        <ComboboxPrimitive.Portal container={container}>
          <ComboboxPrimitive.Positioner
            side={side}
            sideOffset={sideOffset}
            align={align}
            alignOffset={alignOffset}
            anchor={anchor}
            className={phone ? sheetPositionerClass : "isolate z-50"}
          >
            <ComboboxPrimitive.Popup
              data-slot="combobox-content"
              data-chips={!!anchor}
              // On a phone the drawer around it is the dialog.
              role={phone ? "presentation" : undefined}
              className={
                phone
                  ? cn(
                      sheetPopupClass,
                      "group/combobox-content [&_[data-slot=combobox-list]]:max-h-none [&_[data-slot=combobox-list]]:min-h-0 [&_[data-slot=combobox-list]]:flex-1 [&_[data-slot=combobox-list]]:pb-[max(--spacing(2),env(safe-area-inset-bottom))]"
                    )
                  : cn(
                      "bg-popover text-popover-foreground data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 ring-foreground/10 *:data-[slot=input-group]:bg-input/30 *:data-[slot=input-group]:border-input/30 max-h-72 min-w-36 overflow-hidden rounded-lg shadow-md ring-1 duration-100 *:data-[slot=input-group]:m-1 *:data-[slot=input-group]:mb-0 *:data-[slot=input-group]:h-8 *:data-[slot=input-group]:shadow-none data-[side=inline-start]:slide-in-from-right-2 data-[side=inline-end]:slide-in-from-left-2 group/combobox-content relative max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) min-w-[calc(var(--anchor-width)+--spacing(7))] origin-(--transform-origin) data-[chips=true]:min-w-(--anchor-width)",
                      className
                    )
              }
              {...props}
            >
              {phone && (
                <>
                  <SheetHandle />
                  <PhoneSearch placeholder={searchPlaceholder} />
                </>
              )}
              {children}
            </ComboboxPrimitive.Popup>
          </ComboboxPrimitive.Positioner>
        </ComboboxPrimitive.Portal>
      )}
    </MenuDrawer>
  )
}

function ComboboxList({ className, ...props }: ComboboxPrimitive.List.Props) {
  return (
    <ComboboxPrimitive.List
      data-slot="combobox-list"
      className={cn(
        "no-scrollbar max-h-[min(calc(--spacing(72)---spacing(9)),calc(var(--available-height)---spacing(9)))] scroll-py-1 overflow-y-auto p-1 data-empty:p-0 overflow-y-auto overscroll-contain",
        className
      )}
      {...props}
    />
  )
}

function ComboboxItem({
  className,
  children,
  ...props
}: ComboboxPrimitive.Item.Props) {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      className={cn(
        "data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground h-control gap-step-2 rounded-md pe-step-6 ps-step-2 text-ui [&_svg:not([class*='size-'])]:size-4 relative flex w-full cursor-default items-center outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      )}
      {...props}
    >
      {children}
      <ComboboxPrimitive.ItemIndicator
        render={<span className="pointer-events-none absolute inset-e-2 flex size-4 items-center justify-center" />}
      >
        <CheckIcon className="pointer-events-none" />
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  )
}

function ComboboxGroup({ className, ...props }: ComboboxPrimitive.Group.Props) {
  return (
    <ComboboxPrimitive.Group
      data-slot="combobox-group"
      className={cn("", className)}
      {...props}
    />
  )
}

function ComboboxLabel({
  className,
  ...props
}: ComboboxPrimitive.GroupLabel.Props) {
  return (
    <ComboboxPrimitive.GroupLabel
      data-slot="combobox-label"
      className={cn("text-muted-foreground px-2 py-1.5 text-xs", className)}
      {...props}
    />
  )
}

function ComboboxCollection({ ...props }: ComboboxPrimitive.Collection.Props) {
  return (
    <ComboboxPrimitive.Collection data-slot="combobox-collection" {...props} />
  )
}

function ComboboxEmpty({ className, ...props }: ComboboxPrimitive.Empty.Props) {
  return (
    <ComboboxPrimitive.Empty
      data-slot="combobox-empty"
      className={cn("text-muted-foreground hidden w-full justify-center py-2 text-center text-sm group-data-empty/combobox-content:flex", className)}
      {...props}
    />
  )
}

function ComboboxSeparator({
  className,
  ...props
}: ComboboxPrimitive.Separator.Props) {
  return (
    <ComboboxPrimitive.Separator
      data-slot="combobox-separator"
      className={cn("bg-border -mx-1 my-1 h-px", className)}
      {...props}
    />
  )
}

function ComboboxChips({
  className,
  ...props
}: React.ComponentPropsWithRef<typeof ComboboxPrimitive.Chips> &
  ComboboxPrimitive.Chips.Props) {
  return (
    <ComboboxPrimitive.Chips
      data-slot="combobox-chips"
      className={cn("dark:bg-input/30 border-input focus-within:border-ring focus-within:ring-ring/50 has-aria-invalid:ring-destructive/20 dark:has-aria-invalid:ring-destructive/40 has-aria-invalid:border-destructive dark:has-aria-invalid:border-destructive/50 flex min-h-8 flex-wrap items-center gap-1 rounded-lg border bg-transparent bg-clip-padding px-2.5 py-1 text-sm transition-colors focus-within:ring-3 has-aria-invalid:ring-3 has-data-[slot=combobox-chip]:px-1", className)}
      {...props}
    />
  )
}

function ComboboxChip({
  className,
  children,
  showRemove = true,
  ...props
}: ComboboxPrimitive.Chip.Props & {
  showRemove?: boolean
}) {
  return (
    <ComboboxPrimitive.Chip
      data-slot="combobox-chip"
      className={cn(
        "bg-muted text-foreground flex h-[calc(--spacing(5.25))] w-fit items-center justify-center gap-1 rounded-sm px-1.5 text-xs font-medium whitespace-nowrap has-data-[slot=combobox-chip-remove]:pe-0 has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50",
        className
      )}
      {...props}
    >
      {children}
      {showRemove && (
        <ComboboxPrimitive.ChipRemove
          render={<Button variant="ghost" size="icon-xs" />}
          className="-ms-1 opacity-50 hover:opacity-100"
          data-slot="combobox-chip-remove"
        >
          <XIcon className="pointer-events-none" />
        </ComboboxPrimitive.ChipRemove>
      )}
    </ComboboxPrimitive.Chip>
  )
}

// A chip's remove control drawn as a small icon inside the chip, for chips that
// show their own instead of the ghost button that showRemove adds.
function ComboboxChipRemove({
  className,
  ...props
}: ComboboxPrimitive.ChipRemove.Props) {
  return (
    <ComboboxPrimitive.ChipRemove
      data-slot="combobox-chip-dismiss"
      className={cn(
        "-me-0.5 flex size-4 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
        className
      )}
      {...props}
    />
  )
}

function ComboboxChipsInput({
  className,
  ...props
}: ComboboxPrimitive.Input.Props) {
  const { phone } = useSheetContext()
  if (phone) {
    return (
      <PhoneField
        id={props.id}
        disabled={props.disabled}
        placeholder={props.placeholder}
        aria-label={props["aria-label"]}
        aria-labelledby={props["aria-labelledby"]}
        aria-describedby={props["aria-describedby"]}
        className={cn("min-w-16 self-stretch", className)}
      />
    )
  }
  return (
    <ComboboxPrimitive.Input
      data-slot="combobox-chip-input"
      className={cn(
        "min-w-16 flex-1 outline-none",
        className
      )}
      {...props}
    />
  )
}

function useComboboxAnchor() {
  return React.useRef<HTMLDivElement | null>(null)
}

export {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxGroup,
  ComboboxLabel,
  ComboboxCollection,
  ComboboxEmpty,
  ComboboxSeparator,
  ComboboxChips,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChipsInput,
  ComboboxTrigger,
  ComboboxValue,
  useComboboxAnchor,
}
