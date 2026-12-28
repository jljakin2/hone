import { changeDays } from "./lists";
import type { Numbers } from "./read";

type Shown = { now: string; change: string };

const labels = ["Primitives", "Links", "Links per primitive", "Primitives with no links"];

const number = (value: number, decimals = 0) => value.toLocaleString("en-GB", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** A share in whole per cent, never told as none or all when it is not. */
const percent = (share: number) => (share > 0 && share < 1 ? Math.min(99, Math.max(1, Math.round(share * 100))) : share * 100);

/** The change between two numbers as they are shown, so the three always add up. */
function changeOf(now: number, before: number, decimals = 0, unit?: [one: string, many: string]) {
  const change = Number(now.toFixed(decimals)) - Number(before.toFixed(decimals));
  const size = number(Math.abs(change), decimals);
  if (Number(size.replaceAll(",", "")) === 0) return `No change in ${changeDays} days`;
  return `${change > 0 ? "+" : "−"}${size}${unit ? ` ${unit[size === "1" ? 0 : 1]}` : ""} in ${changeDays} days`;
}

function shownOf({ now, before }: { now: Numbers; before: Numbers }): Shown[] {
  // With no primitives then, there was no average and no share to change from.
  const from = (change: string) => (before.primitives ? change : `No primitives ${changeDays} days ago`);
  return [
    { now: number(now.primitives), change: changeOf(now.primitives, before.primitives) },
    { now: number(now.links), change: changeOf(now.links, before.links) },
    { now: number(now.perPrimitive, 2), change: from(changeOf(now.perPrimitive, before.perPrimitive, 2)) },
    {
      now: `${percent(now.unlinked)}%`,
      change: from(changeOf(percent(now.unlinked), percent(before.unlinked), 0, ["point", "points"])),
    },
  ];
}

/** Four plain numbers in a line, each over how it has changed. Without them, their place while they are read. */
export function NumbersStrip({ numbers }: { numbers?: { now: Numbers; before: Numbers } }) {
  const shown = numbers && shownOf(numbers);
  return (
    <dl className="grid grid-cols-2 gap-x-step-4 gap-y-step-5 md:grid-cols-4">
      {labels.map((label, at) => (
        <div key={label} className="flex min-w-0 flex-col">
          <dt className="text-caption text-pretty text-muted-foreground">{label}</dt>
          <dd className="flex min-h-11 flex-col">
            <span className="text-title tabular-nums">{shown?.[at].now}</span>
            <span className="text-caption text-muted-foreground tabular-nums">{shown?.[at].change}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
