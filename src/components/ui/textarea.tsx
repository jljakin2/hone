import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const textareaVariants = cva(
  "border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 disabled:bg-input/50 dark:disabled:bg-input/80 dark:bg-input/30 rounded-lg border bg-transparent px-2.5 py-2 transition-colors focus-visible:ring-3 aria-invalid:ring-3 flex field-sizing-content min-h-16 w-full outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "text-base md:text-sm",
        // Writing on the page: the words alone, in the type of the text around them, with no box.
        page: "min-h-0 resize-none rounded-none border-0 px-0 py-0 dark:bg-transparent focus-visible:ring-0",
        // One more line written on the page, such as another try at a sentence: the page's type with no box, and a thumb tall on a phone.
        try: "min-h-0 resize-none rounded-none border-0 px-0 py-0 dark:bg-transparent focus-visible:ring-0 max-md:py-step-2",
        // An essay's claim at the head of its page: the display role, wrapping, with no box.
        claim: "min-h-0 resize-none rounded-none border-0 px-0 py-0 text-title text-balance dark:bg-transparent focus-visible:ring-0 md:text-display",
        // One line of a list the writer types into, such as an idea: as tall as its row, so a thumb anywhere on the row lands in it. The row around it shows focus.
        line: "min-h-0 resize-none rounded-none border-0 px-0 py-step-3 leading-snug dark:bg-transparent focus-visible:ring-0 md:py-step-2",
        // A note's words on its page: plain text at reading size, growing with what is typed.
        bare: "min-h-0 resize-none rounded-none border-0 px-0 py-0 dark:bg-transparent focus-visible:ring-0",
        // A page's own title, edited in place: a heading that wraps, with no box.
        heading: "min-h-0 resize-none rounded-none border-0 px-0 py-0 text-2xl leading-tight font-semibold tracking-tight text-balance dark:bg-transparent focus-visible:ring-0",
        // A note's title on its own page: the heading, a step larger where the page is wide and the words under it are too.
        // On a phone the field is a thumb tall around its line, and takes no more room for it.
        title: "max-md:-my-2 max-md:py-2 min-h-0 resize-none rounded-none border-0 px-0 py-0 text-(length:--title-size) leading-[1.15] font-semibold tracking-tight text-balance wrap-anywhere dark:bg-transparent focus-visible:ring-0 md:text-(length:--title-size)",
        // A capture in the inbox: words on the card, with no box of their own.
        // The card around it shows focus. Quiet, it gives way to the card's link.
        card: "min-h-0 resize-none rounded-none border-0 px-0 py-0 dark:bg-transparent focus-visible:ring-0 data-[quiet=true]:sr-only",
        // The inbox's capture: a blank sheet filling its drawer on a phone,
        // tall in its dialog on a computer, scrolling once it is full.
        sheet: "min-h-24 flex-1 resize-none overflow-y-auto rounded-none border-0 px-0 py-1 dark:bg-transparent focus-visible:ring-0 md:min-h-60 md:max-h-[50vh]",
        // A long text in a side panel: fills the panel and scrolls, however much is pasted.
        panel: "min-h-0 flex-1 resize-none overflow-y-auto rounded-none border-0 px-0 py-1 [field-sizing:fixed] dark:bg-transparent focus-visible:ring-0",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Textarea({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"textarea"> & VariantProps<typeof textareaVariants>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(textareaVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Textarea }
