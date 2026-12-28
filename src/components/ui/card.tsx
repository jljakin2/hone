import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const cardVariants = cva(
  "group/card flex flex-col gap-(--card-spacing) rounded-xl bg-card py-(--card-spacing) text-sm text-card-foreground ring-1 ring-foreground/10 [--card-spacing:--spacing(4)]",
  {
    variants: {
      variant: {
        default: "",
        // One of Hone's lists, to open and to tick: it answers the pointer, the cursor and a tick as a table's row does.
        item: "relative cursor-pointer gap-2 hover:bg-accent has-[a:focus-visible]:bg-accent data-held:bg-accent data-ticked:bg-accent data-ticked:ring-foreground/40",
      },
    },
    defaultVariants: { variant: "default" },
  }
)

function Card({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return (
    <div
      data-slot="card"
      className={cn(cardVariants({ variant }), className)}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
  return (
    <h3
      data-slot="card-title"
      className={cn("px-(--card-spacing) text-body leading-snug font-medium", className)}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-(--card-spacing) text-ui leading-relaxed", className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn("mt-auto px-(--card-spacing) pt-1 text-caption text-muted-foreground", className)}
      {...props}
    />
  )
}

export { Card, CardTitle, CardContent, CardFooter }
