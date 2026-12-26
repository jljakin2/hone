import { cn } from "@/lib/utils"

function Kbd({
  className,
  tone = "default",
  ...props
}: React.ComponentProps<"kbd"> & {
  /** `primary` on a filled button. */
  tone?: "default" | "primary"
}) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        // A key is no use to a finger: where the pointer is one, no key is named.
        "pointer-coarse:hidden pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm bg-muted px-1 font-sans text-xs font-medium text-muted-foreground select-none in-data-[slot=tooltip-content]:bg-background/20 in-data-[slot=tooltip-content]:text-background dark:in-data-[slot=tooltip-content]:bg-background/10 [&_svg:not([class*='size-'])]:size-3",
        tone === "primary" && "bg-primary-foreground/15 text-primary-foreground",
        className
      )}
      {...props}
    />
  )
}

function KbdGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1 pointer-coarse:hidden", className)}
      {...props}
    />
  )
}

export { Kbd, KbdGroup }
