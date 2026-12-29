"use client";

import { ListChecksIcon, SquareCheckIcon, XIcon } from "lucide-react";
import { createContext, use, useRef, useState } from "react";

import type { MenuAction, MenuGroups } from "@/components/shell/menu";
import { modKey, RowArea, type RowAreaProps, type RowItem } from "@/components/shell/row-area";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

/** What can be done to every row ticked at once, for the bar and the menu alike. */
export type ManyActions = (items: RowItem[]) => MenuAction[];

type Ticks = {
  ticked: ReadonlySet<string>;
  /** Ticks a row or takes its tick off; with `range`, every row from the last one ticked to it. */
  tick: (item: RowItem, on: boolean, range: boolean) => void;
  /** Whether every row there is, is ticked. */
  all: boolean;
  tickAll: (on: boolean) => void;
};

const TicksContext = createContext<Ticks>({ ticked: new Set(), tick: () => undefined, all: false, tickAll: () => undefined });

export const useTicks = () => use(TicksContext);

/**
 * Rows that can be ticked, several at a time, whether they are drawn as a
 * table or as cards. A box comes up on the row pointed at and all of them
 * stay once one is ticked. Shift and a click ticks a range, Cmd or Ctrl+A or
 * the box in a table's headings all of them, and Escape none. While any is ticked a bar at the foot of the list
 * says how many, ticks the rest, and holds what can be done to them; a right click on a ticked row
 * offers the same. Only rows on the screen count: one that a search or a
 * filter has taken off the list is left alone, tick or no tick.
 */
export function SelectArea({
  items,
  many,
  className,
  children,
  actions: rowActions,
  ...area
}: RowAreaProps & { items: RowItem[]; many?: ManyActions; className?: string; children: React.ReactNode }) {
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  // The row last ticked: which item, and which of its rows where it stands under several headings.
  const from = useRef<{ id: string; nth: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);

  // Each once, however many headings it stands under.
  const chosen = [...new Map(items.filter((item) => asked.has(item.id)).map((item) => [item.id, item])).values()];
  const ticked = new Set(chosen.map((item) => item.id));

  function tick(item: RowItem, on: boolean, range: boolean) {
    const last = from.current;
    const start = range && last ? items.indexOf(items.filter((one) => one.id === last.id)[last.nth]) : -1;
    const end = items.indexOf(item);
    const run = start < 0 || end < 0 ? [item.id] : items.slice(Math.min(start, end), Math.max(start, end) + 1).map((item) => item.id);
    const next = new Set(ticked);
    for (const one of run) {
      if (on) next.add(one);
      else next.delete(one);
    }
    from.current = { id: item.id, nth: end < 0 ? 0 : items.slice(0, end).filter((one) => one.id === item.id).length };
    setAsked(next);
  }

  const clear = () => setAsked(new Set());
  const tickAll = (on: boolean) => setAsked(new Set(on ? items.map((item) => item.id) : []));

  /** What removes the rows takes their ticks with it and puts the cursor on the row after them. */
  const actions: MenuAction[] = !many || !chosen.length
    ? []
    : many(chosen).map((action) =>
        action.removes
          ? {
              ...action,
              onSelect: () => {
                const last = items.findLastIndex((item) => ticked.has(item.id));
                const next = items.slice(last + 1).find((item) => !ticked.has(item.id)) ?? items.findLast((item) => !ticked.has(item.id));
                action.onSelect?.();
                clear();
                if (next) root.current?.querySelectorAll<HTMLElement>("[data-row] a[data-row-link]")[items.indexOf(next)]?.focus();
              },
            }
          : action,
      );
  const removes = actions.find((action) => action.removes);

  const groups: MenuGroups = [
    actions.filter((action) => !action.removes),
    [{ id: "clear", label: "Clear selection", icon: <XIcon aria-hidden="true" />, onSelect: clear }],
    actions.filter((action) => action.removes),
  ];

  const all = items.length > 0 && items.every((item) => ticked.has(item.id));

  return (
    <TicksContext value={{ ticked, tick, tickAll, all }}>
      <div ref={root} data-ticking={ticked.size > 0 || undefined}>
        <RowArea
          {...area}
          items={items}
          // The way to the first tick under a thumb, which points at nothing.
          actions={(item) => [
            ...(rowActions?.(item) ?? []),
            ...(many ? [{ id: "select", label: "Select", icon: <SquareCheckIcon aria-hidden="true" />, onSelect: () => tick(item, true, false) }] : []),
          ]}
          className={className}
          manyFor={(item) => (ticked.has(item.id) ? groups : undefined)}
          onKeyDown={(event) => {
            if ((event.target as Element).closest("input:not([type=checkbox]), textarea")) return;
            if (many && modKey(event) && event.key.toLowerCase() === "a") {
              event.preventDefault();
              tickAll(true);
            } else if (ticked.size && event.key === "Escape") {
              event.preventDefault();
              clear();
            } else if (ticked.size && modKey(event) && (event.key === "Backspace" || event.key === "Delete")) {
              // With rows ticked the key is theirs, and never the row the cursor happens to be on.
              event.preventDefault();
              removes?.onSelect?.();
            }
          }}
        >
          {children}
          {ticked.size > 0 && (
            <div
              role="toolbar"
              aria-label="Selection"
              className="sticky bottom-[calc(var(--foot-room)+var(--spacing-step-4))] z-20 mx-auto mt-step-4 flex w-fit max-w-full flex-wrap items-center justify-center gap-step-1 rounded-lg border bg-popover p-step-1 shadow-md"
            >
              <Button type="button" variant="muted" size="icon-bar" aria-label="Clear selection" title="Clear selection" onClick={clear}>
                <XIcon aria-hidden="true" strokeWidth={1.5} />
              </Button>
              <p aria-live="polite" className="shrink-0 pe-step-2 text-ui whitespace-nowrap tabular-nums">
                {chosen.length.toLocaleString("en-GB")} selected
              </p>
              {/* A table folded to one column has no headings, and cards never do: here it is at every width. */}
              <Button type="button" variant="muted" size="bar-panel" aria-label="Select all" title="Select all" disabled={all} onClick={() => tickAll(true)}>
                <ListChecksIcon aria-hidden="true" strokeWidth={1.5} />
                <span className="max-md:hidden">Select all</span>
              </Button>
              {actions.map((action) => (
                <Button
                  key={action.id}
                  type="button"
                  variant={action.removes ? "danger" : "muted"}
                  size="bar-panel"
                  aria-label={action.label}
                  title={action.label}
                  aria-keyshortcuts={action.removes ? "Control+Backspace Meta+Backspace" : undefined}
                  onClick={action.onSelect}
                >
                  {action.icon}
                  <span className="max-md:hidden @max-xl:hidden">{action.label.replace("…", "")}</span>
                </Button>
              ))}
            </div>
          )}
        </RowArea>
      </div>
    </TicksContext>
  );
}

// Hidden, and never on a narrow screen or under a thumb, where nothing is pointed at and "Select" in a row's menu ticks the first.
const untilTicking = "opacity-0 focus-within:opacity-100 group-hover/reveal:opacity-100 max-md:hidden [@media(hover:none)]:invisible";

/** A row's own box: there on the row pointed at or holding the cursor, and on every row once one is ticked. */
export function Tick({ item, className }: { item: RowItem; className?: string }) {
  const { ticked, tick } = useTicks();
  const range = useRef(false);
  return (
    <span
      className={cn(
        "flex items-center",
        !ticked.size && untilTicking,
        className,
      )}
      onPointerDownCapture={(event) => {
        range.current = event.shiftKey;
      }}
      // Shift and a click would select the page's words between.
      onMouseDown={(event) => event.shiftKey && event.preventDefault()}
      onKeyDownCapture={(event) => {
        range.current = event.shiftKey;
      }}
    >
      <Checkbox
        aria-label={`Select ${item.title || item.untitled || "this"}`}
        checked={ticked.has(item.id)}
        onCheckedChange={(on) => tick(item, on, range.current)}
      />
    </span>
  );
}

/** The box over a table's rows, there as theirs are: ticks every row on the list as it is searched and filtered now, and with all of them ticked, none. */
export function TickAll({ className }: { className?: string }) {
  const { ticked, all, tickAll } = useTicks();
  return (
    <span className={cn("flex items-center", !ticked.size && untilTicking, className)}>
      <Checkbox aria-label="Select all" title={all ? "Select none" : "Select all"} checked={all} indeterminate={ticked.size > 0 && !all} onCheckedChange={() => tickAll(!all)} />
    </span>
  );
}
