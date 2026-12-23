import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// A pressable card for one item of the graph. Its edge says what the item is,
// as its shape on the map does: a book's spine, a round primitive, an index card.
const shapeCardVariants = cva(
  "relative flex w-full items-start gap-2.5 border bg-(--map-card) p-3 text-start text-sm text-(--map-ink) shadow-xs outline-none select-none hover:border-(--map-line) focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px",
  {
    variants: {
      shape: {
        source: "rounded-sm border-s-8 border-s-(--map-ink) hover:border-s-(--map-ink)",
        primitive: "rounded-2xl",
        essay: "rounded-md border-(--map-clay) border-t-4 hover:border-(--map-clay)",
      },
      // A primitive as a sticky note, in its region's colour.
      sticky: { true: "rounded-none border-transparent bg-(--map-note) shadow-md hover:border-transparent" },
    },
  }
)

function ShapeCard({
  className,
  shape,
  sticky,
  ...props
}: ButtonPrimitive.Props & Pick<VariantProps<typeof shapeCardVariants>, "sticky"> & { shape: NonNullable<VariantProps<typeof shapeCardVariants>["shape"]> }) {
  return (
    <ButtonPrimitive
      data-slot="shape-card"
      className={cn(shapeCardVariants({ shape, sticky }), className)}
      {...props}
    />
  )
}

export { ShapeCard }
