"use client";

import { useState } from "react";

import { KindIcon } from "@/components/shell/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { addDays, dayInWords, type Days, daysBetween, inWords, monthOf, nothing, sum, tallyOf, weekday, weekStart, yearOf } from "./days";

// One colour, stronger the more was done. The steps are fixed, not measured
// against the busiest day, so a day reads the same whichever year it is in.
const fills = ["bg-muted", "bg-graph-accent/35", "bg-graph-accent/60", "bg-graph-accent/80", "bg-graph-accent"] as const;
const atLeast = [0, 1, 2, 4, 7];
const fillOf = (count: number) => fills[atLeast.findLastIndex((least) => count >= least)];

/** What is done in a year of 365 days touches at most this many weeks. */
const yearWeeks = 53;
/** On a phone the year is two halves, one under the other, each this many weeks. */
const halfWeeks = 27;

const cellClass = "col-start-(--col) row-start-(--row) aspect-square rounded-xs md:col-start-(--wide-col) md:row-start-(--wide-row)";

/** Where a week and a line of it sit, on a phone and on a computer. Line 0 is the months; a computer has the weekdays in its first two columns. */
function place(week: number, line: number) {
  const second = week >= halfWeeks;
  return {
    "--col": (second ? week - halfWeeks : week) + 1,
    "--row": line + (second ? 9 : 1),
    "--wide-col": week + 3,
    "--wide-row": line + 1,
  } as React.CSSProperties;
}

function Weeks({ weeks, children, ...props }: { weeks: number } & React.ComponentProps<"ul">) {
  return (
    <ul
      {...props}
      style={{ "--weeks": `repeat(${weeks + 2}, minmax(0, 1fr))` } as React.CSSProperties}
      className="relative grid grid-cols-27 gap-0.5 md:grid-cols-(--weeks) md:gap-0.75"
    >
      {["Mon", "Wed", "Fri"].map((name, at) => (
        <li key={name} aria-hidden="true" className="hidden text-caption leading-none text-muted-foreground md:col-start-1 md:block md:self-center" style={{ gridRowStart: at * 2 + 2 }}>
          {name}
        </li>
      ))}
      {children}
    </ul>
  );
}

const monthClass =
  "pointer-events-none col-start-(--col) row-start-(--row) h-5 w-0 text-caption whitespace-nowrap text-muted-foreground md:col-start-(--wide-col) md:row-start-(--wide-row)";

/** The first week of each month from one day to another, leaving out one with no room for its name. */
function monthsIn(from: string, to: string, weeks: number) {
  const months: { name: string; week: number }[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (day !== from && !day.endsWith("-01")) continue;
    const week = Math.floor(daysBetween(weekStart(from), day) / 7);
    const last = months.at(-1);
    if (last && week - last.week < 3) months.pop();
    if (week < weeks - 1) months.push({ name: monthOf(day), week });
  }
  return months;
}

/**
 * A year of days, each filled by how much was done on it, with the years
 * before it a press away. The line under it says what was done in the year,
 * and on one day while that day is pointed at or tapped.
 */
export function YearGrid({ days, today }: { days: Days; today: string }) {
  // Null is the year up to today, which is never a nearly empty January.
  const [year, setYear] = useState<number | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);

  const thisYear = yearOf(today);
  const years = [...new Set(Object.keys(days).map(yearOf))].filter((one) => one <= thisYear).sort((a, b) => b - a);
  const from = year === null ? addDays(today, -364) : `${year}-01-01`;
  const to = year === null ? today : `${year}-12-31`;
  const first = weekStart(from);
  const weeks = Math.max(yearWeeks, Math.floor(daysBetween(first, to) / 7) + 1);
  const total = tallyOf(days, from, to > today ? today : to);
  const span = year === null ? "in the past year" : `in ${year}`;
  const { primitives } = total;

  return (
    <section aria-labelledby="home-year" className="flex flex-col gap-step-4">
      <div className="flex flex-col gap-x-step-5 gap-y-step-2 md:min-h-control md:flex-row md:items-center md:justify-between">
        <h2 id="home-year" aria-live="polite" className="flex items-center gap-step-2 text-ui font-normal text-balance text-muted-foreground tabular-nums">
          <KindIcon name="year" />
          {primitives ? primitives.toLocaleString("en-GB") : "No"} {primitives === 1 ? "primitive" : "primitives"} written {span}
        </h2>
        {years.length > 0 && (
          <div role="group" aria-label="Year shown" className="-ms-step-1 flex flex-wrap md:-me-step-2">
            {[null, ...years].map((one) => (
              <Button
                key={one ?? "past"}
                type="button"
                variant="tab"
                size="bar-tab"
                aria-pressed={one === year}
                onClick={() => {
                  setYear(one);
                  setPointed(null);
                }}
              >
                {one ?? "Past year"}
              </Button>
            ))}
          </div>
        )}
      </div>

      <Weeks
        weeks={weeks}
        aria-label={`Each day ${span}`}
        onPointerOver={(event) => setPointed((event.target as Element).closest("[data-day]")?.getAttribute("data-day") ?? null)}
        onPointerLeave={(event) => {
          // A finger leaves as it lifts: the day it tapped stays said.
          if (event.pointerType === "mouse") setPointed(null);
        }}
      >
        {monthsIn(from, to, weeks).map(({ name, week }) => (
          // A phone's first half has no room for a name over its last week: it goes over the next, at the start of the second.
          <li
            key={`${name}-${week}`}
            aria-hidden="true"
            className={monthClass}
            style={{ ...place(week, 0), ...(week === halfWeeks - 1 && { "--col": 1, "--row": 9 }) } as React.CSSProperties}
          >
            {name}
          </li>
        ))}
        {Array.from({ length: daysBetween(from, to) + 1 }, (_, at) => {
          const day = addDays(from, at);
          const style = place(Math.floor(daysBetween(first, day) / 7), weekday(day) + 1);
          if (day > today) return <li key={day} aria-hidden="true" className={cn(cellClass, "bg-muted/40")} style={style} />;
          const tally = days[day] ?? nothing;
          return (
            <li
              key={day}
              data-day={day}
              aria-label={`${dayInWords(day)}: ${inWords(tally) || "nothing"}`}
              className={cn(cellClass, fillOf(sum(tally)), pointed === day && "ring-2 ring-foreground/70")}
              style={style}
            />
          );
        })}
      </Weeks>

      <div className="flex min-h-8 items-start justify-between gap-step-4 text-caption text-muted-foreground md:min-h-4">
        <p className="text-pretty tabular-nums">
          {pointed ? (
            <>
              <span className="text-foreground">{dayInWords(pointed)}</span> {inWords(days[pointed] ?? nothing) || "nothing"}
            </>
          ) : (
            inWords(total, "primitives")
          )}
        </p>
        <Scale />
      </div>
    </section>
  );
}

function Scale() {
  return (
    <div aria-hidden="true" className="flex h-4 shrink-0 items-center gap-0.75">
      <span className="me-step-1">Fewer</span>
      {fills.map((fill) => (
        <span key={fill} className={cn("size-2.5 rounded-xs", fill)} />
      ))}
      <span className="ms-step-1">More</span>
    </div>
  );
}

/** The grid's place while its days are read: every day of it, empty. */
export function YearGridSkeleton() {
  return (
    <div className="flex flex-col gap-step-4">
      <div className="flex flex-col gap-y-step-2 md:h-control md:justify-center">
        <div className="flex h-5 items-center">
          <div className="h-3.5 w-56 rounded-md bg-muted" />
        </div>
        <div className="h-touch md:hidden" />
      </div>
      <Weeks weeks={yearWeeks}>
        <li className={monthClass} style={place(0, 0)} />
        <li className={monthClass} style={place(halfWeeks, 0)} />
        {Array.from({ length: yearWeeks * 7 }, (_, at) => (
          <li key={at} className={cn(cellClass, "bg-muted")} style={place(Math.floor(at / 7), (at % 7) + 1)} />
        ))}
      </Weeks>
      <div className="h-8 md:h-4" />
    </div>
  );
}
