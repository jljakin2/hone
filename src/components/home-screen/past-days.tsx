"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";

import { atFirst, dayInWords } from "./days";
import type { Memory } from "./memories";
import { MemoryCards, type MenuNeeds } from "./memory-cards";
import { Section } from "./section";

/** Something written around today in an earlier year. */
export type Past = Memory & { day: string; yearsAgo: number };

/**
 * What was written around today in earlier years, as cards, the latest year
 * first and a day's notes together. Each says in its last quiet line how long
 * ago that was. A day shows its first three; the rest take their places among
 * the others when asked for.
 */
export function PastDays({ exact, past, ...menu }: { exact: boolean; past: Past[] } & MenuNeeds) {
  const [all, setAll] = useState(false);
  const title = exact || !past.length ? "On this day" : "Around this day";
  const first = useMemo(() => past.filter((item, at) => past.slice(0, at).filter((one) => one.day === item.day).length < atFirst), [past]);
  const more = past.length - first.length;
  const sections = useMemo(
    () => [
      {
        id: "home-past",
        items: (all ? past : first).map(({ day, yearsAgo, ...memory }) => ({
          ...memory,
          note: `${yearsAgo} ${yearsAgo === 1 ? "year" : "years"} ago, ${dayInWords(day)}`,
        })),
      },
    ],
    [all, first, past],
  );
  return (
    <Section id="home-past" title={title} icon="on this day" count={past.length}>
      {past.length ? (
        <MemoryCards label={title} sections={sections} {...menu} />
      ) : (
        <p className="text-ui text-pretty text-muted-foreground">Nothing written this week in an earlier year.</p>
      )}
      {more > 0 && (
        <Button type="button" variant="muted" size="line" aria-expanded={all} className="-ms-step-2 self-start" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `${more.toLocaleString("en-GB")} more`}
        </Button>
      )}
    </Section>
  );
}
