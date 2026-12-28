import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        muted:
          "text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground aria-pressed:bg-muted aria-pressed:text-foreground dark:hover:bg-muted/50",
        // Removes something, said quietly: beside other quiet buttons, in the colour of what it does.
        danger:
          "text-destructive hover:bg-destructive/10 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:hover:bg-destructive/20",
        // The × at the end of a tag's chip, the chip's own colour over the end of its name.
        // The small round x at the corner of a chip, clear of its words.
        chip: "rounded-full border-border bg-background text-muted-foreground shadow-xs hover:text-foreground [&_svg:not([class*='size-'])]:size-2.5",
        // A control in the page's bar: a filter, sort. Plain weight, quiet until pointed at or set.
        bar:
          "font-normal text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground data-set:bg-accent data-set:text-foreground dark:hover:bg-muted/50",
        // One of a page's views in its bar; the one shown is filled.
        tab:
          "rounded-md font-normal text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-foreground aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=step]:bg-accent aria-[current=step]:font-medium aria-[current=step]:text-foreground",
        // The bar's one primary action. On a phone its icon alone, filled at the control's size inside a thumb's reach.
        action:
          "bg-primary text-primary-foreground hover:bg-primary/80 max-md:bg-transparent max-md:hover:bg-transparent max-md:[&_svg]:size-control! max-md:[&_svg]:rounded-md max-md:[&_svg]:bg-primary max-md:[&_svg]:p-step-2",
        // There all the time yet never asking to be looked at, such as the "…" at the end of every row on a phone.
        quiet:
          "text-muted-foreground/60 hover:text-foreground aria-expanded:text-foreground",
        // One of a list of choices in a panel or a finder: its words as the page's text, from the start, on as many lines as they need.
        option:
          "justify-start rounded-md text-start font-normal whitespace-normal text-foreground hover:bg-accent aria-[current=true]:bg-accent",
        // An action on a list row, which is already filled under the pointer.
        row:
          "text-muted-foreground hover:bg-background hover:text-foreground aria-expanded:bg-background aria-expanded:text-foreground",
        // A column's name, which sorts its table: the header's own quiet words, plainer still until pointed at or in use.
        sort: "border-0 font-normal text-muted-foreground hover:bg-muted hover:text-foreground data-on:text-foreground",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
        // Afloat over the page at the foot of a phone's screen (the dock): a pill on the surface of things that float.
        float:
          "rounded-full border-border bg-popover font-normal text-muted-foreground shadow-md hover:text-foreground",
        // One choice of a segmented switch on a muted track; the pressed one is raised.
        segment:
          "text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        // In a line of status under the bar: small beside its words, a thumb tall on a phone.
        line: "h-touch gap-1 rounded-[min(var(--radius-md),10px)] px-3 text-sm md:h-6 md:px-2 md:text-xs",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-ui in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        // Big enough for a thumb on a phone (44px); the large size on a computer.
        tap: "h-11 gap-1.5 px-3.5 text-base has-data-[icon=inline-start]:ps-3 md:h-9 md:px-2.5 md:text-sm md:has-data-[icon=inline-start]:ps-2",
        // Words on a quiet line under a title that are also a button: the line's own type, and a thumb's height on a phone.
        inline: "thumb relative h-7 gap-1.5 rounded-md px-1.5 text-sm font-normal max-md:h-9",
        // In the page's bar: the control height, the UI type role.
        bar: "h-control gap-step-1 px-step-2 text-ui [&_svg:not([class*='size-'])]:size-3.5",
        // A choice in a list: as tall as its words, a thumb's height on a phone, a row's on a computer.
        option: "h-auto min-h-touch w-full items-start gap-step-2 px-step-2 py-step-2 text-body md:min-h-row md:text-ui",
        // A found thing in a finder's list: one line, its parts on the same baseline.
        found: "h-auto min-h-touch w-full items-center gap-step-3 px-step-2 py-step-1 text-body md:min-h-row md:text-ui",
        // A point's number in the page's margin: figures that line up down the page.
        margin: "h-7 w-10 justify-end px-step-1 text-ui tabular-nums",
        // One of the bar's views where a phone shows them too: a thumb's height there.
        "bar-tab": "h-control gap-step-1 px-step-2 text-ui max-md:h-touch max-md:px-step-1 max-md:min-w-touch",
        // A quiet control in the bar with its name beside its icon: the icon alone, a thumb wide, on a phone.
        "bar-panel": "h-control gap-step-1 px-step-2 text-ui max-md:size-touch max-md:px-0 [&_svg:not([class*='size-'])]:size-4",
        // The bar's one primary action: its icon alone on a phone, and in a bar as short of room as a small window's beside the sidebar.
        "bar-action": "h-control gap-step-1 px-step-2 text-ui max-md:size-touch max-md:px-0 md:has-[kbd]:pe-step-1 @max-[46rem]/bar:has-[kbd]:pe-step-2",
        // An icon in the page's bar: a thumb's 44px on a phone, the control height on a computer.
        "icon-bar": "size-touch md:size-control",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
        // An icon a thumb can hit on a phone (44px).
        "icon-tap": "size-11",
      },
      // Shown when its row (a `group/reveal`) is pointed at or holds the cursor, and always on a phone, which has no pointing.
      reveal: {
        true: "opacity-0 group-focus-within/reveal:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:hover)]:group-hover/reveal:opacity-100 max-md:opacity-100 [@media(hover:none)]:opacity-100",
        false: "",
      },
      // Drawn smaller than a thumb, a thumb's target all the same (`thumb`, in globals.css). Its place must be positioned.
      thumb: {
        true: "thumb",
        false: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      reveal: false,
      thumb: false,
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  reveal = false,
  thumb = false,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, reveal, thumb, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
