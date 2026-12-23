import { useId } from "react";

import { kindPlurals, kinds, sourceTypeLabels, sourceTypes } from "@/lib/notes/kinds";
import { cn } from "@/lib/utils";
import { size, type Family } from "@/lib/vault/files";
import type { Skipped, Unresolved } from "@/lib/vault/plan";
import type { ShelfCounts } from "@/lib/vault/shelf-counts";

export const number = (n: number) => n.toLocaleString("en-GB");

/** `part` is a row that breaks down the one above it. */
export type SummaryRow = { label: string; value: string; part?: boolean };

/** Label on the left, count on the right, one row each. */
export function SummaryList({ rows }: { rows: SummaryRow[] }) {
  return (
    <dl className="flex flex-col rounded-lg border text-sm">
      {rows.map(({ label, value, part }) => (
        <div
          key={label}
          className={cn("flex items-baseline justify-between gap-4 px-4", part ? "pb-2 ps-8" : "border-t py-2.5 first:border-t-0")}
        >
          <dt className={cn(part && "text-muted-foreground")}>{label}</dt>
          <dd className="text-muted-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const sum = (counts: (number | undefined)[]) => counts.reduce<number>((all, n) => all + (n ?? 0), 0);

/** What sits on each of the vault's shelves, a row each, for an import and for the re-sort. None for a vault without them. */
export function shelfRows(counts: ShelfCounts): SummaryRow[] {
  const primitives = kinds.filter((kind) => counts.primitives[kind]);
  const types = sourceTypes.filter((type) => counts.sources[type]);
  const rows: SummaryRow[] = [];
  const add = (label: string, n: number, parts: SummaryRow[] = [], note = "") => {
    if (n) rows.push({ label, value: `${number(n)}${note}` }, ...parts);
  };
  add(
    "Primitives",
    sum(Object.values(counts.primitives)),
    primitives.map((kind) => ({ label: kindPlurals[kind], value: number(counts.primitives[kind]!), part: true })),
  );
  add("Sources", sum(Object.values(counts.sources)), [
    ...types.map((type) => ({ label: sourceTypeLabels[type].many, value: number(counts.sources[type]), part: true })),
    ...(counts.sources.other ? [{ label: "Other sources", value: number(counts.sources.other), part: true }] : []),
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

/** The same rows before and after an import: what will come in, then what came in. */
export function summaryRows(counts: Counts, done: boolean): SummaryRow[] {
  const alreadyHere = (n: number) => (n ? `, ${number(n)} already here` : "");
  const images = counts.files || counts.filesAlreadyHere;
  return [
    { label: "Markdown files", value: `${number(counts.notes + counts.texts)} ${done ? "brought in" : "new"}${alreadyHere(counts.alreadyHere)}` },
    ...shelfRows(counts.shelves),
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
    { label: "Links to missing files", value: number(counts.unresolved) },
    { label: "Not brought in", value: number(counts.skipped) },
  ];
}

export function Listing({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5">
        <h3 id={id} className="text-sm font-medium">
          {title}
        </h3>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      <ul aria-labelledby={id} className="flex max-h-72 flex-col divide-y overflow-y-auto rounded-lg border text-sm">
        {children}
      </ul>
    </div>
  );
}

/** What the writer should know about: links that lead nowhere and files left out. */
export function LeftOut({ unresolved, skipped }: { unresolved: Unresolved[]; skipped: Skipped[] }) {
  return (
    <>
      {unresolved.length > 0 && (
        <Listing
          title="Links to missing files"
          hint="These files link to others that were not in the folder. The links stay in the text; nothing is made for them."
        >
          {unresolved.map(({ path, title, target }) => (
            <li key={`${path}\n${target}`} className="flex flex-col px-4 py-2">
              <span className="break-words">
                {title} <span aria-hidden="true" className="text-muted-foreground">→</span>
                <span className="sr-only">links to</span> {target}
              </span>
              <span className="break-all text-xs text-muted-foreground">{path}</span>
            </li>
          ))}
        </Listing>
      )}
      {skipped.length > 0 && (
        <Listing
          title="Not brought in"
          hint="Markdown files, images up to 20 MB (JPEG, PNG, WebP, GIF, AVIF and HEIC), and videos, PDFs and audio up to 50 MB come in. Everything else is listed here."
        >
          {skipped.map(({ path, reason }) => (
            <li key={`${path}\n${reason}`} className="flex flex-col px-4 py-2">
              <span className="break-all font-mono text-xs">{path}</span>
              <span className="break-words text-muted-foreground">{reason}</span>
            </li>
          ))}
        </Listing>
      )}
    </>
  );
}
