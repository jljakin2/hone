"use client"

import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cn } from "cn"
import { BookIcon } from "lucide-react"

import { type PlacedItem, type PrimitiveKind, tally } from "@/lib/graph/graph"

// The three things on the board, each drawn as what it is: a source is a wide
// white card with a book on it, a primitive a square sticky in the colour of
// its kind, an atomic essay an index card with a clay rule. What is written on
// them comes and goes with the zoom (`data-zoom` on the board): nothing is
// ever drawn too small to read.

const stickyColour: Record<PrimitiveKind | "plain", string> = {
  idea: "bg-sticky-idea",
  question: "bg-sticky-question",
  quote: "bg-sticky-quote",
  story: "bg-sticky-story",
  experiment: "bg-sticky-experiment",
  plain: "bg-sticky-plain",
}

const base =
  "group/item pointer-events-auto absolute cursor-pointer text-start outline-none transition-opacity duration-150 select-none focus-visible:ring-3 focus-visible:ring-ring/50 data-faded:opacity-20 data-picked:z-1 data-picked:ring-[length:calc(2.5px*var(--inv))] data-picked:ring-foreground"
const surface = "bg-card text-card-foreground shadow-xs ring-1 ring-foreground/10"
const words = "absolute inset-0 [content-visibility:auto] group-data-[zoom=far]/board:hidden"
const small = "hidden group-data-fine/board:block"

function BoardItem({ item }: { item: PlacedItem }) {
  const place = {
    left: item.x,
    top: item.y,
    width: item.width,
    height: item.height,
  }
  const props = {
    tabIndex: -1,
    "data-slot": "board-item",
    "data-id": item.id,
    "aria-label": `${item.label}: ${item.title}`,
    style: place,
  } as const

  if (item.shape === "source") {
    return (
      <ButtonPrimitive {...props} className={cn(base, surface, "flex items-center gap-3.5 rounded-lg px-3.5")}>
        <span className="grid size-13 shrink-0 place-items-center rounded-md bg-foreground text-background">
          <BookIcon aria-hidden="true" className="size-6 group-data-[zoom=far]/board:hidden" />
        </span>
        <span className="flex min-w-0 flex-col gap-1 group-data-[zoom=far]/board:hidden">
          <span className="line-clamp-2 text-[17px] leading-[1.25] font-semibold tracking-tight wrap-anywhere">{item.title}</span>
          <span className={cn(small, "truncate text-xs text-muted-foreground")}>
            {item.label} · {tally(item.primitives.length, "primitive")}
          </span>
        </span>
      </ButtonPrimitive>
    )
  }

  if (item.shape === "essay") {
    return (
      <ButtonPrimitive {...props} className={cn(base, surface, "rounded-md")}>
        <span className="absolute inset-x-0 top-11.5 h-0.5 bg-clay" />
        <span className={cn(words, "flex flex-col")}>
          <span className="flex h-11.5 shrink-0 items-center justify-between gap-3 px-4.5 text-xs">
            <span className={cn(small, "font-medium text-clay")}>{item.label}</span>
            <span className={cn(small, "text-muted-foreground tabular-nums")}>{tally(item.primitives.length, "primitive")}</span>
          </span>
          <span className="mx-4.5 mt-4 line-clamp-5 text-[22px] leading-[1.3] font-semibold tracking-tight text-balance wrap-anywhere">{item.title}</span>
        </span>
      </ButtonPrimitive>
    )
  }

  return (
    <ButtonPrimitive {...props} className={cn(base, "rounded-xs text-sticky-foreground", stickyColour[item.kind ?? "plain"])}>
      <span className={cn(words, "flex flex-col p-2.75")}>
        <span className="line-clamp-5 text-[length:clamp(10px,calc(14px*var(--inv)),15.5px)] leading-[1.22] font-medium wrap-anywhere group-data-[zoom=close]/board:line-clamp-3">{item.title}</span>
        <span className="mt-1.25 line-clamp-5 hidden text-[7.5px] leading-[1.4] opacity-75 wrap-anywhere group-data-[zoom=close]/board:[display:-webkit-box]">{item.opening}</span>
        <span className={cn(small, "mt-auto text-[length:clamp(7px,calc(10.5px*var(--inv)),11.5px)] leading-[1.3] font-medium opacity-65")}>{item.label}</span>
      </span>
      {item.essays.length > 0 && <span className="absolute end-0 bottom-0 size-5 bg-clay [clip-path:polygon(100%_0,100%_100%,0_100%)]" />}
    </ButtonPrimitive>
  )
}

export { BoardItem, stickyColour }
