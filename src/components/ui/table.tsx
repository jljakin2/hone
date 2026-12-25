"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const tableVariants = cva("w-full caption-bottom text-sm", {
  variants: {
    // Fixed: the columns keep the widths given, and long words are cut, so a
    // narrow screen never scrolls sideways.
    layout: { auto: "", fixed: "table-fixed" },
  },
  defaultVariants: { layout: "auto" },
})

function Table({
  className,
  layout,
  ...props
}: React.ComponentProps<"table"> & VariantProps<typeof tableVariants>) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto">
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

const tableHeadVariants = cva(
  "px-2 align-middle [&:has([role=checkbox])]:pe-0",
  {
    variants: {
      textAlign: alignVariants,
      variant: {
        default: "h-8 text-xs font-normal whitespace-nowrap text-muted-foreground",
        // Names the rows under it, with room above to set them apart.
        group: "truncate pt-6 pb-2 text-sm font-medium",
      },
    },
    defaultVariants: { textAlign: "start", variant: "default" },
  }
)

function TableHead({
  className,
  textAlign,
  variant,
  ...props
}: React.ComponentProps<"th"> & VariantProps<typeof tableHeadVariants>) {
  return (
    <th
      data-slot="table-head"
      className={cn(tableHeadVariants({ textAlign, variant }), className)}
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
      },
      // A message across the table, such as an empty one: room around it, and wrapping.
      size: { default: "", message: "py-12 whitespace-normal" },
    },
    defaultVariants: { textAlign: "start", tone: "default", size: "default" },
  }
)

function TableCell({
  className,
  textAlign,
  tone,
  size,
  ...props
}: React.ComponentProps<"td"> & VariantProps<typeof tableCellVariants>) {
  return (
    <td
      data-slot="table-cell"
      className={cn(tableCellVariants({ textAlign, tone, size }), className)}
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
