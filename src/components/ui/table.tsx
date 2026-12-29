"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const tableVariants = cva("w-full caption-bottom text-sm", {
  variants: {
    // Fixed: the columns keep the widths given, and long words are cut, so a
    // narrow screen never scrolls sideways. Its borders are its cells' own, so
    // a heading that stays at the top as the rows pass keeps its line.
    layout: { auto: "", fixed: "table-fixed border-separate border-spacing-0" },
  },
  defaultVariants: { layout: "auto" },
})

function Table({
  className,
  layout,
  ...props
}: React.ComponentProps<"table"> & VariantProps<typeof tableVariants>) {
  return (
    // A box that scrolls would hold a fixed table's headings, which are to stay at the top of the page.
    <div data-slot="table-container" className={cn("relative w-full", layout !== "fixed" && "overflow-x-auto")}>
      <table
        data-slot="table"
        className={cn(tableVariants({ layout }), className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

const tableRowVariants = cva("border-b transition-colors", {
  variants: {
    variant: {
      default:
        "hover:bg-muted/50 has-aria-expanded:bg-muted/50 has-[a:focus-visible]:bg-muted/50 data-[state=selected]:bg-muted",
      // A header or a message: nothing to point at.
      still: "",
      // One of Hone's lists: filled under the pointer, with the cursor in it, with its menu open or ticked.
      // The fill runs on into the page's margin on both sides, where a row's own controls come up, so its words stay on the page's edge.
      item: "cursor-pointer border-0 hover:bg-accent has-[a:focus-visible]:bg-accent data-held:bg-accent data-ticked:bg-accent *:relative *:bg-inherit md:*:first:before:absolute md:*:first:before:inset-y-0 md:*:first:before:-bottom-px md:*:first:before:end-full md:*:first:before:w-step-5 md:*:first:before:rounded-s-md md:*:first:before:bg-inherit md:*:last:before:absolute md:*:last:before:inset-y-0 md:*:last:before:-bottom-px md:*:last:before:start-full md:*:last:before:w-step-5 md:*:last:before:rounded-e-md md:*:last:before:bg-inherit",
    },
  },
  defaultVariants: { variant: "default" },
})

function TableRow({
  className,
  variant,
  ...props
}: React.ComponentProps<"tr"> & VariantProps<typeof tableRowVariants>) {
  return (
    <tr
      data-slot="table-row"
      className={cn(tableRowVariants({ variant }), className)}
      {...props}
    />
  )
}

const alignVariants = { start: "text-start", end: "text-end", center: "text-center" }

// Where the table is too narrow for a column it closes to nothing. It stays a
// column, so a heading that spans them all still spans as many as there are.
const foldVariants = {
  never: "",
  narrow: "@max-lg:p-0 @max-lg:*:hidden",
  medium: "@max-[52rem]:p-0 @max-[52rem]:*:hidden",
}

// None: a column of a control, and the title's, whose words start where the page's do. Before: the room is all at a
// column's start, so the last one ends where the page does. Ticking: a phone has no margin for the boxes, so while
// rows are ticked their titles make room for them.
const padVariants = { default: "", none: "px-0", before: "ps-step-4 pe-0", ticking: "px-0 max-md:ps-step-6" }

// Ground for the margins beside a heading that stays, so a box passing under it does not show there.
const marginGround =
  "md:first:before:absolute md:first:before:inset-y-0 md:first:before:-bottom-px md:first:before:end-full md:first:before:w-step-5 md:first:before:bg-background md:last:after:absolute md:last:after:inset-y-0 md:last:after:-bottom-px md:last:after:start-full md:last:after:w-step-5 md:last:after:bg-background"

const tableHeadVariants = cva(
  "px-2 align-middle [&:has([role=checkbox])]:pe-0",
  {
    variants: {
      textAlign: alignVariants,
      variant: {
        default: "h-8 text-xs font-normal whitespace-nowrap text-muted-foreground",
        // Names the rows under it, with room above to set them apart.
        group: "truncate pt-6 pb-2 text-sm font-medium",
        // A column's name over one of Hone's lists: the quietest words on the page, on a line, and there as the rows pass.
        column: `z-10 h-row border-b bg-background text-caption font-normal whitespace-nowrap text-muted-foreground ${marginGround}`,
        // The name of the rows under it, a step louder than the columns'.
        section: `z-5 h-11 border-b bg-background px-0 align-bottom text-ui font-medium ${marginGround}`,
      },
      pad: padVariants,
      fold: foldVariants,
    },
    defaultVariants: { textAlign: "start", variant: "default", fold: "never" },
  }
)

function TableHead({
  className,
  textAlign,
  variant,
  fold,
  pad,
  ...props
}: React.ComponentProps<"th"> & VariantProps<typeof tableHeadVariants>) {
  return (
    <th
      data-slot="table-head"
      className={cn(tableHeadVariants({ textAlign, variant, fold, pad }), className)}
      {...props}
    />
  )
}

const tableCellVariants = cva(
  "px-2 py-2.5 align-middle whitespace-nowrap [&:has([role=checkbox])]:pe-0",
  {
    variants: {
      textAlign: alignVariants,
      tone: {
        default: "",
        // Supporting detail, such as a date: small, quiet and in even figures.
        quiet: "text-xs text-muted-foreground tabular-nums",
        // The same in one of Hone's lists, on the row's hairline.
        detail: "border-b border-border/50 text-caption text-muted-foreground tabular-nums",
        title: "border-b border-border/50 text-ui",
      },
      // A message across the table, such as an empty one: room around it, and wrapping.
      // An item is a row of Hone's lists: a row's height on a computer, a thumb's under one.
      size: { default: "", message: "py-12 whitespace-normal", item: "h-row py-0 pointer-coarse:h-touch" },
      fold: foldVariants,
      pad: padVariants,
    },
    defaultVariants: { textAlign: "start", tone: "default", size: "default", fold: "never" },
  }
)

function TableCell({
  className,
  textAlign,
  tone,
  size,
  fold,
  pad,
  ...props
}: React.ComponentProps<"td"> & VariantProps<typeof tableCellVariants>) {
  return (
    <td
      data-slot="table-cell"
      className={cn(tableCellVariants({ textAlign, tone, size, fold, pad }), className)}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
