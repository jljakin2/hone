import { cn } from "@/lib/utils"

/** Holds the space of what is loading, without pulsing: nothing should seem to be waited on (decision 0017). */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("bg-muted rounded-md", className)}
      {...props}
    />
  )
}

export { Skeleton }
