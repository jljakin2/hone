import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const inputVariants = cva(
  "dark:bg-input/30 border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 disabled:bg-input/50 dark:disabled:bg-input/80 h-8 rounded-lg border bg-transparent px-2.5 py-1 transition-colors file:h-6 file:text-sm file:font-medium focus-visible:ring-3 aria-invalid:ring-3 w-full min-w-0 outline-none file:inline-flex file:border-0 file:bg-transparent file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "text-base md:text-sm",
        // A list's search in the page's bar: filled and borderless until it has the cursor.
        search:
          "h-touch rounded-md border-transparent bg-muted/60 ps-step-6 pe-step-6 text-body focus-visible:bg-background md:h-control md:text-ui dark:bg-muted/60 dark:focus-visible:bg-background [&::-webkit-search-cancel-button]:hidden",
        // The field at the head of a finder: no box, the dialog around it is the box.
        finder: "h-touch rounded-none border-0 px-0 text-body focus-visible:ring-0 dark:bg-transparent [&::-webkit-search-cancel-button]:hidden",
        // Text edited in place, such as a title: no box, and the type of the text around it.
        bare: "h-auto border-transparent px-0 shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent",
        // A value set in a line of text, such as a note's source: as wide as its words, a box only when pointed at.
        inline: "h-7 w-auto min-w-0 field-sizing-content rounded-md border-transparent px-1.5 text-sm shadow-none hover:bg-accent focus-visible:border-ring dark:bg-transparent dark:hover:bg-accent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Input({
  className,
  type,
  variant = "default",
  ...props
}: React.ComponentProps<"input"> & VariantProps<typeof inputVariants>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(inputVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Input }
