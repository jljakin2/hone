import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn } from "@/lib/utils";

// A pressable card for one item of the graph, made as the graph is drawn: flat,
// with the graph's one thin line round it. What the item is shows as its block
// beside the title, which the caller puts in.
function ShapeCard({ className, ...props }: ButtonPrimitive.Props) {
  return (
    <ButtonPrimitive
      data-slot="shape-card"
      className={cn(
        "relative flex w-full items-start gap-2.5 rounded-xl border border-graph-line bg-card p-3 text-start text-sm text-card-foreground outline-none select-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px",
        className,
      )}
      {...props}
    />
  );
}

export { ShapeCard };
