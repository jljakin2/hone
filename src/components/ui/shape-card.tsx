import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// A pressable card for one item of the graph, made as the item is on the
// board: a source is a white card with a dark spine, a primitive a sticky
// (its colour comes from its kind, through className), an atomic essay an
// index card under a clay rule.
const shapeCardVariants = cva("relative flex w-full items-start gap-2.5 p-3 text-start text-sm outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px", {
  variants: {
    shape: {
      source: "rounded-lg border-s-4 border-s-foreground bg-card text-card-foreground shadow-xs ring-1 ring-foreground/10 hover:ring-foreground/25",
      primitive: "min-h-24 rounded-xs text-sticky-foreground hover:brightness-97",
      essay: "rounded-md border-t-2 border-t-clay bg-card text-card-foreground shadow-xs ring-1 ring-foreground/10 hover:ring-foreground/25",
    },
  },
})

function ShapeCard({
  className,
  shape,
  ...props
}: ButtonPrimitive.Props & {
  shape: NonNullable<VariantProps<typeof shapeCardVariants>["shape"]>
}) {
  return <ButtonPrimitive data-slot="shape-card" className={cn(shapeCardVariants({ shape }), className)} {...props} />
}

export { ShapeCard }
