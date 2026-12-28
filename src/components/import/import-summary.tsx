import { ChevronDownIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { kindPlurals, kinds, sourceTypeLabels, sourceTypes } from "@/lib/notes/kinds";
import { cn } from "@/lib/utils";
import { size, type Family } from "@/lib/vault/files";
import type { Skipped, Unresolved } from "@/lib/vault/plan";
import type { ShelfCounts } from "@/lib/vault/shelf-counts";

import { Name, Names } from "./names";

export const number = (n: number) => n.toLocaleString("en-GB");

/** "1 file" or "12 files", with the count as a person reads it. */
export function plural(n: number, one: string, many: string) {
  return `${number(n)} ${n === 1 ? one : many}`;
}

/**
 * `inside` is a row that breaks down the one above it. `parts` are what the
 * row's own count is made of, said on one quiet line under it. `detail` opens
 * under the row: each thing it counts, by name; `open` shows it from the start.
 */
export type SummaryRow = {
  label: string;
  value: string;
  inside?: boolean;
  parts?: { label: string; value: string }[];
  detail?: React.ReactNode;
  open?: boolean;
};

const rowClass = "flex flex-wrap items-baseline justify-between gap-x-step-4";

/**
 * What a folder or a workspace holds, a row each under a hairline, with no
 * box: what it is at the left, how many at the right. A row with names behind
 * its count opens in place to show them.
 */
export function SummaryList({ rows }: { rows: SummaryRow[] }) {
  return (
    <dl className="flex flex-col border-b text-ui">
      {rows.map(({ label, value, inside, parts, detail, open }) =>
        detail ? (
          <Collapsible key={label} defaultOpen={open} className={cn(rowClass, "items-center border-t py-step-1 max-md:py-0")}>
            <dt className="-ms-step-2">
              <CollapsibleTrigger render={<Button variant="ghost" size="inline" className="group/trigger max-md:h-touch" />}>
                {label}
                <ChevronDownIcon
                  data-icon="inline-end"
                  aria-hidden="true"
                  className="text-muted-foreground transition-transform group-aria-expanded/trigger:rotate-180 motion-reduce:transition-none"
                />
              </CollapsibleTrigger>
            </dt>
            <dd className="tabular-nums">{value}</dd>
            <CollapsibleContent render={<dd />} className="basis-full pt-step-1 pb-step-3">
              {detail}
            </CollapsibleContent>
          </Collapsible>
        ) : (
          <div key={label} className={cn(rowClass, inside ? "pb-step-2 ps-step-4" : "border-t py-step-2")}>
            <dt className={cn(inside && "text-muted-foreground")}>{label}</dt>
            <dd className={cn("text-end tabular-nums", inside && "text-muted-foreground")}>{value}</dd>
            {parts && parts.length > 0 && (
              <dd className="flex basis-full flex-wrap gap-x-step-3 pt-step-1 text-caption text-muted-foreground">
                {parts.map((part) => (
                  <span key={part.label} className="whitespace-nowrap">
                    {part.label} <span className="tabular-nums">{part.value}</span>
                  </span>
                ))}
              </dd>
            )}
          </div>
        ),
      )}
    </dl>
  );
}

const sum = (counts: (number | undefined)[]) => counts.reduce<number>((all, n) => all + (n ?? 0), 0);

/** What sits on each of the vault's shelves, a row each, for an import and for the re-sort. None for a vault without them. */
export function shelfRows(counts: ShelfCounts): SummaryRow[] {
  const primitives = kinds.filter((kind) => counts.primitives[kind]);
  const types = sourceTypes.filter((type) => counts.sources[type]);
  const rows: SummaryRow[] = [];
  const add = (label: string, n: number, parts: SummaryRow["parts"] = [], note = "") => {
    if (n) rows.push({ label, value: `${number(n)}${note}`, parts });
  };
  add(
    "Primitives",
    sum(Object.values(counts.primitives)),
    primitives.map((kind) => ({ label: kindPlurals[kind], value: number(counts.primitives[kind]!) })),
  );
  add("Sources", sum(Object.values(counts.sources)), [
    ...types.map((type) => ({ label: sourceTypeLabels[type].many, value: number(counts.sources[type]) })),
    ...(counts.sources.other ? [{ label: "Other", value: number(counts.sources.other) }] : []),
  ]);
  add("Atomic essays", counts.atomicEssays);
  add("In the inbox", counts.inbox);
  add("Tag files", counts.tagFiles, [], ", now tags");
  add("Templates", counts.templates, [], ", not primitives; kept for export");
  if (rows.length) add("Other primitives", counts.other);
  return rows;
}

export type Counts = {
  shelves: ShelfCounts;
  notes: number;
  /** Tag files and templates. */
  texts: number;
  alreadyHere: number;
  tags: number;
  links: number;
  /** Links the notes write between two files already here that Hone does not have. Counted apart from the links of new files. */
  linksHere?: number;
  unresolved: number;
  skipped: number;
  files: number;
  fileBytes: number;
  filesAlreadyHere: number;
  /** How many of the files are images, videos, PDFs and audio. */
  families: Record<Family, number>;
};

const familyNames: [Family, string][] = [
  ["image", "Images"],
  ["video", "videos"],
  ["pdf", "PDFs"],
  ["audio", "audio"],
];

/** "Images", "Images and videos" or "Images, PDFs and audio": what the files are. */
function filesLabel(families: Record<Family, number>): string {
  const names = familyNames.filter(([family]) => families[family]).map(([, name]) => name);
  if (!names.length) return "Files";
  const [first, ...rest] = names;
  const all = [first[0].toUpperCase() + first.slice(1), ...rest];
  return all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0];
}

/**
 * The same rows before and after an import: what will come in, then what came
 * in. The files a link could not find and the files left out are behind their
 * counts, each by name with why.
 */
export function summaryRows(
  counts: Counts,
  done: boolean,
  named: { unresolved: Unresolved[]; skipped: Skipped[]; cameIn?: Skipped[] },
): SummaryRow[] {
  const cameIn = named.cameIn ?? [];
  const alreadyHere = (n: number) => (n ? `, ${number(n)} already here` : "");
  const images = counts.files || counts.filesAlreadyHere;
  return [
    { label: "Markdown files", value: `${number(counts.notes + counts.texts)} ${done ? "brought in" : "new"}${alreadyHere(counts.alreadyHere)}` },
    ...shelfRows(counts.shelves).map((row) => ({ ...row, inside: true })),
    ...(images
      ? [
          {
            label: filesLabel(counts.families),
            value: `${number(counts.files)} ${done ? "brought in" : "new"}${counts.files ? `, ${size(counts.fileBytes)}` : ""}${alreadyHere(counts.filesAlreadyHere)}`,
          },
        ]
      : []),
    { label: "Tags", value: `${number(counts.tags)} ${done ? "created" : "new"}` },
    { label: "Links", value: `${number(counts.links)} ${done ? "made" : "new"}` },
    ...(counts.linksHere ? [{ label: "Links written in files already here, not made in Hone", value: number(counts.linksHere) }] : []),
    {
      label: "Links to missing files",
      value: number(counts.unresolved),
      detail: named.unresolved.length > 0 && (
        <Names hint="These files link to others that are not in the folder. The links stay in the text, and nothing is made for them.">
          {named.unresolved.map(({ path, title, target }) => (
            <Name key={`${path}\n${target}`} name={path}>
              {title} <span aria-hidden="true">→</span>
              <span className="sr-only">links to</span> {target}
            </Name>
          ))}
        </Names>
      ),
    },
    {
      label: "Not brought in",
      value: number(counts.skipped),
      // Once it is over, what was left out is the news.
      open: done,
      detail: named.skipped.length > 0 && (
        <Names hint="Markdown files come in, with images up to 20 MB (JPEG, PNG, WebP, GIF, AVIF and HEIC) and videos, PDFs and audio up to 50 MB. Everything else stays where it is.">
          {named.skipped.map(({ path, reason }) => (
            <Name key={`${path}\n${reason}`} name={path}>
              {reason}
            </Name>
          ))}
        </Names>
      ),
    },
    // Files that are in, each without a tag that could not be one. Not among what was left out.
    ...(cameIn.length
      ? [
          {
            label: "Tags too long to keep",
            value: number(cameIn.length),
            detail: (
              <Names hint="A tag can be 60 characters at most. These files come in whole; only the tag is left off.">
                {cameIn.map(({ path, reason }) => (
                  <Name key={`${path}\n${reason}`} name={path}>
                    {reason}
                  </Name>
                ))}
              </Names>
            ),
          },
        ]
      : []),
  ];
}
