"use client";

import { strToU8, zipSync } from "fflate";
import { DownloadIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { Listing, number, SummaryList } from "@/components/import/import-summary";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { exportFiles, exportLinks, exportNotes, exportTags, exportTexts } from "@/lib/vault/actions";
import {
  buildExport,
  fetchImages,
  type Export,
  type ExportNote,
  type ExportText,
  type ExportVaultFile,
  type Missing,
} from "@/lib/vault/export";

const zipName = "hone-vault.zip";

type Step =
  | { name: "reading"; read: number }
  | { name: "failed" }
  | { name: "ready"; exported: Export; images: Images; missing: Missing[]; downloaded: boolean };

/** Each image's bytes, by its path in the folder. */
type Images = Record<string, Uint8Array>;

/** Reads every note and vault image, a page at a time, and works out the files in the browser, images included. */
async function readWorkspace(onPage: (read: number) => void) {
  const notes: ExportNote[] = [];
  let after: string | null = null;
  do {
    const page = await exportNotes(after);
    notes.push(...page.notes);
    onPage(notes.length);
    after = page.last;
  } while (after);
  const texts: ExportText[] = [];
  do {
    const page = await exportTexts(after);
    texts.push(...page.texts);
    after = page.last;
  } while (after);
  const vaultFiles: ExportVaultFile[] = [];
  do {
    const page = await exportFiles(after);
    vaultFiles.push(...page.files);
    after = page.last;
  } while (after);
  const [links, tags] = await Promise.all([exportLinks(), exportTags()]);
  const exported = await buildExport({ notes, texts, links, tags, vaultFiles });
  const { bytes, missing } = await fetchImages(exported);
  return { exported, images: bytes, missing };
}

/** One .zip of Markdown files and their images: unzipped, it is the folder. */
function download(exported: Export, images: Images) {
  const zip = zipSync({ ...Object.fromEntries(exported.files.map((file) => [file.path, strToU8(file.text)])), ...images });
  const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = zipName;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers read the file well after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Shows what will go out, and everything that will not come back exactly, then downloads it. */
export function VaultExport() {
  const [step, setStep] = useState<Step>({ name: "reading", read: 0 });
  const headingId = useId();

  // Each try reads the workspace again; a try the writer has left is ignored.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    readWorkspace((count) => current && setStep({ name: "reading", read: count })).then(
      ({ exported, images, missing }) =>
        current && setStep({ name: "ready", exported, images, missing, downloaded: false }),
      () => current && setStep({ name: "failed" }),
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  if (step.name === "reading") {
    return (
      <p role="status" className="text-sm text-muted-foreground text-pretty">
        Reading your workspace…{step.read > 0 && ` ${number(step.read)} so far`}
      </p>
    );
  }

  if (step.name === "failed") {
    return (
      <div className="flex flex-col gap-3">
        <Alert variant="destructive">
          <AlertDescription>Your workspace could not be read. Try again.</AlertDescription>
        </Alert>
        <div>
          <Button
            variant="outline"
            onClick={() => {
              setStep({ name: "reading", read: 0 });
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </div>
      </div>
    );
  }

  const { exported } = step;
  const { counts } = exported;
  if (counts.notes === 0 && counts.texts === 0) return <p className="text-sm text-muted-foreground text-pretty">There is nothing to export yet.</p>;

  const markdownFiles = counts.notes + counts.texts;
  const madeInHone = counts.madeInHone ? `, ${number(counts.madeInHone)} made in Hone` : "";
  const tagsLeftOut = counts.tagsLeftOut ? `, ${number(counts.tagsLeftOut)} on nothing left out` : "";
  const imagesLeftOut = step.missing.length ? `, ${number(step.missing.length)} left out` : "";
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h2 id={headingId} className="text-sm font-medium text-balance">
          What will go out
        </h2>
        <SummaryList
          rows={[
            { label: "Markdown files", value: `${number(markdownFiles)}${madeInHone}` },
            ...(counts.texts ? [{ label: "Tag files and templates", value: number(counts.texts), part: true }] : []),
            { label: "Tags", value: `${number(counts.tags)}${tagsLeftOut}` },
            { label: "Links", value: number(counts.links) },
            ...(counts.images ? [{ label: "Images", value: number(counts.images) }] : []),
            ...(counts.vaultFiles
              ? [{ label: "Vault files", value: `${number(counts.vaultFiles - step.missing.length)}${imagesLeftOut}` }]
              : []),
            { label: "Different from the vault", value: number(counts.differences) },
          ]}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() => {
              download(exported, step.images);
              setStep({ ...step, downloaded: true });
            }}
          >
            <DownloadIcon data-icon="inline-start" aria-hidden="true" strokeWidth={1.5} />
            Download {number(markdownFiles)} {markdownFiles === 1 ? "Markdown file" : "Markdown files"}
          </Button>
          {step.downloaded && (
            <p role="status" className="text-sm text-muted-foreground">
              Downloaded {zipName}.
            </p>
          )}
        </div>
        <p className="text-sm text-muted-foreground text-pretty">
          A .zip file: unzipped, it is a folder you can open as an Obsidian vault. Line breaks are written as LF.
          Images in your captures go in an attachments folder; files from a vault you imported go back to their own paths.
        </p>
      </div>

      {step.missing.length > 0 && (
        <Listing title="Left out of the download" hint="These vault files could not go out. Everything else did.">
          {step.missing.map(({ path, reason }) => (
            <li key={path} className="flex flex-col gap-0.5 px-4 py-2">
              <span className="break-all font-mono text-xs">{path}</span>
              <span className="break-words text-muted-foreground">{reason}</span>
            </li>
          ))}
        </Listing>
      )}

      {counts.differences > 0 && (
        <Listing
          title="Differences"
          hint="What will not come back exactly if this folder is imported into an empty workspace, worked out by running the import on it."
        >
          {exported.notices.map((notice) => (
            <li key={notice} className="flex flex-col gap-0.5 px-4 py-2">
              <span className="font-mono text-xs">Workspace</span>
              <span className="break-words text-muted-foreground">{notice}</span>
            </li>
          ))}
          {exported.differences.map(({ path, changes }) => (
            <li key={path} className="flex flex-col gap-0.5 px-4 py-2">
              <span className="break-all font-mono text-xs">{path}</span>
              {changes.map((change, index) => (
                <span key={index} className="break-words text-muted-foreground">
                  {change}
                </span>
              ))}
            </li>
          ))}
        </Listing>
      )}
    </section>
  );
}
