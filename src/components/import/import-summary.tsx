import { useId } from "react";

import { size, type Family } from "@/lib/vault/files";
import type { Skipped, Unresolved } from "@/lib/vault/plan";

export const number = (n: number) => n.toLocaleString("en-GB");

export type SummaryRow = { label: string; value: string };

/** Label on the left, count on the right, one row each. */
export function SummaryList({ rows }: { rows: SummaryRow[] }) {
  return (
    <dl className="flex flex-col divide-y rounded-lg border text-sm">
      {rows.map(({ label, value }) => (
        <div key={label} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
          <dt>{label}</dt>
          <dd className="text-muted-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type Counts = {
  notes: number;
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
    { label: "Notes", value: `${number(counts.notes)} ${done ? "brought in" : "new"}${alreadyHere(counts.alreadyHere)}` },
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
          hint="These notes link to files that were not in the folder. The links stay in the text; no note is made for them."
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
          hint="Markdown notes, images up to 20 MB (JPEG, PNG, WebP, GIF, AVIF and HEIC), and videos, PDFs and audio up to 50 MB come in. Everything else is listed here."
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
