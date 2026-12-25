import * as React from "react"
import Link from "next/link"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

// A stone on the stepping-stones map. It opens its note, or an essay, as a link, or while
// picking is a toggle button. A picked stone has a heavy outline and a tick,
// not only a change of colour.
const stoneVariants = cva(
  "outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
  {
    variants: {
      ring: {
        centre:
          "flex w-fit max-w-full items-center gap-1 rounded-2xl border-2 border-foreground bg-background px-2.5 py-0.5 text-xs leading-4 font-medium hover:bg-accent aria-pressed:border-2 aria-pressed:border-foreground aria-pressed:font-medium",
        near: "flex w-fit max-w-full items-center gap-1 rounded-2xl border bg-background px-2.5 py-1 text-xs leading-4 hover:bg-accent aria-pressed:border-2 aria-pressed:border-foreground aria-pressed:font-medium",
        // An essay that uses the note: square corners and a heavy left edge, like a page, where a note is a pill.
        essay: "flex w-fit max-w-full items-center gap-1 rounded-sm border border-s-2 border-s-foreground/60 bg-background px-2.5 py-1 text-xs leading-4 hover:bg-accent",
        // The dot and its label; the label is the quieter text.
        far: "group/stone flex w-fit max-w-full items-center gap-1.5 rounded-md bg-background py-0.5 text-xs leading-4 text-muted-foreground hover:text-foreground",
      },
    },
  }
)

type StoneProps = React.ComponentProps<"button"> &
  Required<VariantProps<typeof stoneVariants>> & {
    /** Where the stone leads. Without it the stone is a button. */
    href?: string
  }

function Stone({ ring, href, className, ...props }: StoneProps) {
  const classes = cn(stoneVariants({ ring }), className)
  if (href) {
    // The trigger that renders a stone passes it the props of whichever element it is.
    const linkProps = props as React.ComponentProps<"a">
    return <Link data-slot="stone" href={href} className={classes} {...linkProps} />
  }
  return <button data-slot="stone" type="button" className={classes} {...props} />
}

export { Stone, stoneVariants }
