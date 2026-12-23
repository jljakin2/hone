import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// A pressable card for one item of the graph. Its edge says what the item is,
// as its shape on the map does: a book's spine, a round primitive, an index card.
const shapeCardVariants = cva(
  "relative flex w-full items-start gap-2.5 border bg-card p-3 text-start text-sm text-card-foreground outline-none select-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px",
  {
    variants: {
      shape: {
        source: "rounded-sm border-s-8 border-s-foreground",
        primitive: "rounded-2xl",
        essay: "rounded-md border-foreground",
      },
    },
  }
)

function ShapeCard({
  className,
  shape,
  ...props
}: ButtonPrimitive.Props & Required<VariantProps<typeof shapeCardVariants>>) {
  return (
    <ButtonPrimitive
      data-slot="shape-card"
      className={cn(shapeCardVariants({ shape }), className)}
      {...props}
    />
  )
}

export { ShapeCard }
