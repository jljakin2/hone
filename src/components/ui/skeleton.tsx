import { cn } from "cn"

function Skeleton({
  className,
  still = false,
  ...props
}: React.ComponentProps<"div"> & {
  /** Holds the space without pulsing, where nothing should seem to be waited on. */
  still?: boolean
}) {
  return (
    <div
      data-slot="skeleton"
      className={cn("bg-muted rounded-md", !still && "animate-pulse", className)}
      {...props}
    />
  )
}

export { Skeleton }
