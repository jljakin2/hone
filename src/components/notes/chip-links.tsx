import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

/** One list seen whole or a part at a time: a chip for all of it, then one for each part, with its count. */
export function ChipLinks({
  label,
  name,
  path,
  total,
  chips,
  current,
}: {
  label: string;
  /** The part's name in the address. */
  name: string;
  path: string;
  total: number;
  chips: { value: string; label: string; count: number }[];
  current: string | undefined;
}) {
  // With one part or none, there is nothing to choose between.
  if (chips.length < 2) return null;
  const all = [{ value: undefined, label: "All", count: total }, ...chips];
  return (
    <nav aria-label={label} className="flex flex-wrap gap-step-2">
      {all.map((chip) => (
        <Link
          key={chip.label}
          href={chip.value ? `${path}?${name}=${chip.value}` : path}
          aria-current={chip.value === current ? "true" : undefined}
          className={buttonVariants({ variant: chip.value === current ? "secondary" : "outline", size: "sm" })}
        >
          {chip.label}
          <span className="text-muted-foreground tabular-nums">{chip.count.toLocaleString("en-GB")}</span>
        </Link>
      ))}
    </nav>
  );
}
