"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { getImportState, importFiles, importLinks, importNotes, importSources, importTexts } from "@/lib/vault/actions";
import { linkBatches, linksPerBatch, noteBatches, textBatches, type NoteRow } from "@/lib/vault/batches";
import { checkFolder, countLinks, looksLikePartOfAVault, narrowToVault, type FolderCheck } from "@/lib/vault/check";
import {
  familyOf,
  fileBucket,
  fileKind,
  readFile,
  sendFile,
  size,
  type Family,
  type FileRow,
  type PlannedFile,
} from "@/lib/vault/files";
import { filesFromDrop } from "@/lib/vault/folder";
import { pairKey, planImport, readVault, type AlreadyHere, type ImportPlan, type Skipped, type VaultFile } from "@/lib/vault/plan";
import { byPath } from "@/lib/vault/resolve";
import { countShelves } from "@/lib/vault/shelf-counts";
import type { VaultText } from "@/lib/vault/sort";

import { useDevice } from "./device";
import { FolderPicker, WhatHoneDoes, type Load } from "./folder-picker";
import { ImportProgress, shareOf, totalsOf, type Phase, type Progressed } from "./import-progress";
import { number, plural, SummaryList, summaryRows, type SummaryRow } from "./import-summary";
import { importLine, importTitle, PageHead } from "./page-head";
import { NeedsAComputer, QuickSteps, WhereIsMyVault } from "./vault-guide";
import { partOfAVaultNotice, WrongPickAlert } from "./wrong-pick";

/** Of what a folder planned to bring in, what is stored now. Read back from the workspace, never counted on the way. */
type Added = { notes: number; texts: number; tags: number; links: number; files: number; fileBytes: number };

function storedOf(plan: ImportPlan, here: AlreadyHere): Added {
  const paths = new Set(here.paths);
  const tags = new Set(here.tags.map((tag) => tag.toLowerCase()));
  const links = new Set((here.links ?? []).map(pairKey));
  const files = new Set(here.files.map((path) => path.toLowerCase()));
  const sent = plan.files.filter((file) => files.has(file.path.toLowerCase()));
  return {
    notes: plan.notes.filter((note) => paths.has(note.path)).length,
    texts: plan.texts.filter((text) => paths.has(text.path)).length,
    tags: plan.newTags.filter((tag) => tags.has(tag.toLowerCase())).length,
    links: plan.links.filter((pair) => links.has(pairKey(pair))).length,
    files: sent.length,
    fileBytes: sent.reduce((sum, file) => sum + file.size, 0),
  };
}

/** Files read at once while a folder is checked. */
const filesReadAtOnce = 8;

/**
 * The plan without the files that cannot come in, each under what is not
 * brought in with why. They are read as the sending reads them, so the button
 * never counts a file the import would then leave out.
 */
async function withoutUnreadable(plan: ImportPlan): Promise<ImportPlan> {
  const files: PlannedFile[] = [];
  const skipped = [...plan.skipped];
  for (let from = 0; from < plan.files.length; from += filesReadAtOnce) {
    const group = plan.files.slice(from, from + filesReadAtOnce);
    const read = await Promise.all(group.map(readFile));
    group.forEach((file, index) => {
      const result = read[index];
      if ("skipped" in result) skipped.push({ path: file.path, reason: result.skipped });
      else files.push(file);
    });
  }
  if (files.length === plan.files.length) return plan;
  return {
    ...plan,
    files,
    fileBytes: files.reduce((sum, file) => sum + file.size, 0),
    skipped: skipped.sort((a, b) => byPath(a.path, b.path)),
  };
}

/** Files sent at once. Each group is recorded before the next is sent. */
const filesAtOnce = 4;

/** Where a run got to, so Try again and Carry on go on from the batch it stopped at. */
type Run = {
  texts: VaultText[][];
  notes: NoteRow[][];
  links: [string, string][][];
  sources: [string, string, string][][];
  files: PlannedFile[];
  next: { texts: number; notes: number; links: number; sources: number; files: number };
  /** Images found unreadable on the way, each with why. */
  leftOut: Skipped[];
};

/** A folder that has been read: what it will bring in, and the name it was picked by. */
type Read = { plan: ImportPlan; picked: string | null };

type Step =
  | { name: "pick"; error?: string; retry?: () => void }
  | { name: "reading"; files?: number }
  | { name: "wrong"; check: Extract<FolderCheck, { ok: false }>; files: VaultFile[] }
  | ({ name: "preview"; notice?: string } & Read)
  | ({ name: "importing"; progress: Progressed } & Read)
  | ({ name: "failed"; progress: Progressed } & Read)
  | ({ name: "stopped"; added: Added } & Read)
  | ({ name: "done"; added: Added; leftOut: Skipped[] } & Read);

/** The links the folder's notes write between two files already here that Hone does not have. Why it lacks them is not known. */
function linksNotMade(plan: ImportPlan): number {
  const coming = new Set(plan.notes.map((note) => note.path));
  return plan.links.filter((pair) => !pair.some((path) => coming.has(path))).length;
}

function countsOf(plan: ImportPlan) {
  const linksHere = linksNotMade(plan);
  return {
    shelves: countShelves(plan.notes, plan.texts),
    texts: plan.texts.length,
    notes: plan.notes.length,
    alreadyHere: plan.alreadyHere,
    tags: plan.newTags.length,
    // The links of the files coming in, apart from those between files already here.
    links: plan.links.length - linksHere,
    linksHere,
    unresolved: plan.unresolved.length,
    skipped: leftOutOf(plan.skipped).length,
    files: plan.files.length,
    fileBytes: plan.fileBytes,
    filesAlreadyHere: plan.filesAlreadyHere,
    families: familiesIn(plan.files),
  };
}

/** The files that did not come in. One that came in without a tag too long to be one is not among them. */
const leftOutOf = (skipped: Skipped[]) => skipped.filter((file) => !file.cameIn);
const cameInOf = (skipped: Skipped[]) => skipped.filter((file) => file.cameIn);

/** How many of the files are images, videos, PDFs and audio, by their names. */
function familiesIn(files: PlannedFile[]): Record<Family, number> {
  const counts: Record<Family, number> = { image: 0, video: 0, pdf: 0, audio: 0 };
  for (const file of files) {
    const kind = fileKind(file.path);
    if (kind && "type" in kind) counts[familyOf(kind.type)]++;
  }
  return counts;
}

/** "Import 4 Markdown files", "Import 12 images" or "Import 4 Markdown files, 12 images, 2 videos and 1 PDF". */
function importLabel({ notes: { length: notes }, texts, links, sources, files }: ImportPlan): string {
  if (!notes && !texts.length && !files.length) {
    return links.length
      ? `Make ${plural(links.length, "link", "links")}`
      : `Match ${plural(sources.length, "primitive to its source", "primitives to their sources")}`;
  }
  const { image, video, pdf, audio } = familiesIn(files);
  const parts = [
    notes ? plural(notes + texts.length, "Markdown file", "Markdown files") : "",
    // Named only when they are all there is of the vault's text; beside notes they are counted with them.
    !notes && texts.length ? plural(texts.length, "tag file or template", "tag files and templates") : "",
    image ? plural(image, "image", "images") : "",
    video ? plural(video, "video", "videos") : "",
    pdf ? plural(pdf, "PDF", "PDFs") : "",
    audio ? plural(audio, "audio file", "audio files") : "",
  ].filter(Boolean);
  return `Import ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]}`;
}

const quoted = (picked: string | null) => (picked ? `“${picked}”` : "this folder");

/** The one line under the page's name: what is about to happen, is happening, or happened. */
function lineOf(step: Step): string {
  switch (step.name) {
    case "pick":
    case "reading":
    case "wrong":
      return importLine;
    case "preview": {
      const here = step.plan.alreadyHere + step.plan.filesAlreadyHere;
      const kept = here
        ? ` ${plural(here, "file is already here and is", "files are already here and are")} left exactly as ${here === 1 ? "it is" : "they are"}.`
        : "";
      return `You picked ${quoted(step.picked)}. Nothing is saved until you import it.${kept}`;
    }
    case "importing":
      return `Bringing in ${quoted(step.picked)}. Keep this page open until it finishes.`;
    case "failed":
      return `Bringing in ${quoted(step.picked)} stopped part way. What was saved before it stopped is still here.`;
    case "stopped":
      return `You stopped part way through ${quoted(step.picked)}. What is counted below is in Hone, with the links among it.`;
    case "done": {
      const leftOut = leftOutOf(step.plan.skipped).length + step.leftOut.length;
      const what = step.picked ? `“${step.picked}”` : "The folder";
      return leftOut ? `${what} is in Hone, except what is listed under Not brought in.` : `${what} is in Hone.`;
    }
  }
}

/**
 * Pick a folder, see what it will bring in, confirm, watch it come in, see
 * what came in. Nothing is saved until the writer confirms, and a folder that
 * is not a vault is named for what it is before anything is read.
 */
export function VaultImport({ children }: { children?: React.ReactNode }) {
  const [step, setStep] = useState<Step>({ name: "pick" });
  const run = useRef<Run | null>(null);
  const workspace = useRef("");
  // Asked to stop: by the writer, or by the page being left.
  const stop = useRef(false);
  // The furthest the bar has been.
  const furthest = useRef(0);
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const device = useDevice();

  async function read(load: Load) {
    setStep({ name: "reading" });
    try {
      const files = await load();
      if (!files.length) return setStep({ name: "pick", error: "That folder is empty. Choose the folder with your vault’s name." });
      const check = checkFolder(files.map((file) => file.path));
      if (!check.ok) return setStep({ name: "wrong", check, files });
      setStep({ name: "reading", files: files.length });
      // What is already here is asked of Hone, not read from the folder: when that fails the folder is fine.
      const [vault, here] = await Promise.all([readVault(files), getImportState().catch(() => null)]);
      if (!here) {
        return setStep({
          name: "pick",
          error: "The connection dropped while checking what is already in Hone. Nothing was brought in. Check it and try again.",
          retry: () => read(async () => files),
        });
      }
      workspace.current = here.workspace;
      const plan = await withoutUnreadable(planImport(vault, here));
      const links = { links: countLinks(vault.notes), missing: plan.unresolved.length };
      const notice = looksLikePartOfAVault({ vaultAtTop: check.vaultAtTop, ...links })
        ? partOfAVaultNotice({ picked: check.picked, ...links })
        : undefined;
      setStep({ name: "preview", plan, picked: check.picked, notice });
    } catch {
      setStep({ name: "pick", error: "That folder could not be read. Choose it again, or drag it onto this page." });
    }
  }

  async function start({ plan, picked }: Read) {
    run.current ??= {
      texts: textBatches(plan.texts),
      notes: noteBatches(plan.notes),
      links: linkBatches(plan.links),
      sources: linkBatches(plan.sources),
      files: plan.files,
      next: { texts: 0, notes: 0, links: 0, sources: 0, files: 0 },
      leftOut: [],
    };
    const current = run.current;
    const { next } = current;
    const sent = (batches: unknown[][], upTo: number) => batches.slice(0, upTo).flat().length;
    const bytesBefore = (index: number) => current.files.slice(0, index).reduce((sum, file) => sum + file.size, 0);

    let phase: Phase = "markdown";
    // Of the group of files being sent: how many have gone, and their bytes.
    let group = { files: 0, bytes: 0 };
    const progress = (): Progressed => {
      const done = {
        markdown: sent(current.texts, next.texts) + sent(current.notes, next.notes),
        links: Math.min(next.links * linksPerBatch, plan.links.length),
        sources: Math.min(next.sources * linksPerBatch, plan.sources.length),
        files: Math.min(next.files, current.files.length) + group.files,
      };
      const bytes = bytesBefore(next.files) + group.bytes;
      // A group of files sent again never moves the bar back.
      furthest.current = Math.max(furthest.current, shareOf(plan, done, bytes));
      return { phase, stopping: stop.current, done, bytes, share: furthest.current };
    };
    const show = () => setStep({ name: "importing", plan, picked, progress: progress() });
    const failed = () => {
      stop.current = false;
      setStep({ name: "failed", plan, picked, progress: progress() });
    };
    // Stopped before every Markdown file was in.
    let partWay = false;

    try {
      // Tag files first, so a tag is spelled as its file is.
      for (; next.texts < current.texts.length && !stop.current; next.texts++) {
        show();
        const result = await importTexts(current.texts[next.texts]);
        if ("error" in result) return failed();
      }
      for (; next.notes < current.notes.length && !stop.current; next.notes++) {
        show();
        const result = await importNotes(current.notes[next.notes]);
        if ("error" in result) return failed();
      }
      partWay = next.texts < current.texts.length || next.notes < current.notes.length;

      // Every link and source the folder plans is sent, however the import got here: one whose file is not in
      // yet is dropped there, and one already made is left alone. So a batch that was saved though its answer
      // was lost keeps its links, and the same folder again always puts right what an earlier import left untied.
      phase = "links";
      for (; next.links < current.links.length; next.links++) {
        show();
        const result = await importLinks(current.links[next.links]);
        if ("error" in result) return failed();
      }
      phase = "sources";
      for (; next.sources < current.sources.length; next.sources++) {
        show();
        const result = await importSources(current.sources[next.sources]);
        if (result.error) return failed();
      }

      phase = "files";
      if (current.files.length && !partWay) {
        const bucket = createClient().storage.from(fileBucket);
        for (; next.files < current.files.length && !stop.current; next.files += filesAtOnce) {
          const files = current.files.slice(next.files, next.files + filesAtOnce);
          group = { files: 0, bytes: 0 };
          show();
          const results = await Promise.all(
            files.map(async (file) => {
              const result = await sendFile(bucket, workspace.current, file);
              group = { files: group.files + 1, bytes: group.bytes + file.size };
              show();
              return { file, result };
            }),
          );
          // Counted again from the start of the group if it is sent again; counted with the files before it if it went.
          group = { files: 0, bytes: 0 };
          if (results.some(({ result }) => "failed" in result)) return failed();
          const rows: FileRow[] = results.flatMap(({ result }) => ("row" in result ? [result.row] : []));
          if (rows.length) {
            const recorded = await importFiles(rows);
            if ("error" in recorded) return failed();
          }
          for (const { file, result } of results) {
            if ("skipped" in result) current.leftOut.push({ path: file.path, reason: result.skipped });
          }
        }
      }
    } catch {
      return failed();
    }

    // What the page says came in is what is stored, read back: an answer lost on the way is not a file lost.
    let added: Added;
    try {
      added = storedOf(plan, await getImportState());
    } catch {
      return failed();
    }

    stop.current = false;
    // The links are sent again from the first whenever the import goes on: more of their files are in by then.
    Object.assign(next, { links: 0, sources: 0 });
    if (partWay || next.files < current.files.length) return setStep({ name: "stopped", plan, picked, added });
    run.current = null;
    setStep({ name: "done", plan, picked, added, leftOut: current.leftOut });
  }

  function stopNow() {
    stop.current = true;
    setStep((now) => (now.name === "importing" ? { ...now, progress: { ...now.progress, stopping: true } } : now));
  }

  function again() {
    run.current = null;
    furthest.current = 0;
    setStep({ name: "pick" });
  }

  // Leaving the page stops the import: what is in is tied up, as Stop does, and the rest is not sent.
  useEffect(() => {
    stop.current = false;
    return () => {
      stop.current = true;
    };
  }, []);

  // Each new state is a new page in the same place: the keyboard and a screen reader start again from its name.
  const state = step.name === "failed" ? "importing" : step.name === "wrong" || step.name === "reading" ? "pick" : step.name;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else heading.current?.focus();
  }, [state]);

  // Closing the tab cuts it off where it is, so the browser asks first.
  const importing = step.name === "importing";
  useEffect(() => {
    if (!importing) return;
    const stay = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [importing]);

  // The whole page takes a dropped folder, sidebar and margins included, not only the box.
  const picking = step.name === "pick" || step.name === "wrong";
  const [over, setOver] = useState(false);
  const readRef = useRef(read);
  useEffect(() => {
    readRef.current = read;
  });
  useEffect(() => {
    // Only files: dragging selected text or a link around the page is left to the browser.
    const files = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const dragOver = (event: DragEvent) => {
      if (!files(event)) return;
      event.preventDefault();
      setOver(true);
    };
    // Leaving for nothing is leaving the window.
    const leave = (event: DragEvent) => {
      if (event.relatedTarget === null) setOver(false);
    };
    const drop = (event: DragEvent) => {
      if (!files(event)) return;
      event.preventDefault();
      setOver(false);
      const { items } = event.dataTransfer!;
      if (picking) readRef.current(() => filesFromDrop(items));
    };
    document.addEventListener("dragover", dragOver);
    document.addEventListener("dragleave", leave);
    document.addEventListener("drop", drop);
    return () => {
      document.removeEventListener("dragover", dragOver);
      document.removeEventListener("dragleave", leave);
      document.removeEventListener("drop", drop);
    };
  }, [picking]);

  function body() {
    switch (step.name) {
      case "pick":
      case "reading":
      case "wrong":
        if (device?.phone && !device.canPickFolder) return <NeedsAComputer />;
        return (
          <>
            <div className="flex flex-col gap-step-3">
              <FolderPicker
                reading={step.name === "reading" && { files: step.files }}
                phone={device?.phone ?? false}
                over={over && picking}
                onFiles={read}
              />
              {step.name === "pick" && step.error && (
                <Alert variant="destructive">
                  <AlertDescription>{step.error}</AlertDescription>
                </Alert>
              )}
              {step.name === "pick" && step.retry && (
                <div>
                  <Button size="tap" onClick={step.retry}>
                    Try again
                  </Button>
                </div>
              )}
              {step.name === "wrong" && (
                <WrongPickAlert check={step.check} onTake={(vault) => read(() => narrowToVault(step.files, vault))} />
              )}
              <div className="flex flex-col gap-step-1 text-muted-foreground">
                <QuickSteps device={device} />
                {!device?.phone && <WhereIsMyVault device={device} />}
              </div>
            </div>
            <WhatHoneDoes />
          </>
        );
      case "preview":
        return <Preview step={step} onConfirm={() => start(step)} onCancel={again} />;
      case "importing":
      case "failed":
        return (
          <Importing
            step={step}
            onStop={stopNow}
            onAgain={() => start(step)}
            onStopHere={() => {
              stop.current = true;
              void start(step);
            }}
          />
        );
      case "stopped":
        return <Stopped step={step} onCarryOn={() => start(step)} onAgain={again} />;
      case "done":
        return <Finished step={step} onAgain={again} />;
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-step-6">
      <PageHead id={headingId} ref={heading} title={importTitle}>
        {lineOf(step)}
      </PageHead>
      {body()}
      {picking && children}
    </section>
  );
}

/** What the folder holds, before anything is saved, with the one button that brings it in. */
function Preview({ step, onConfirm, onCancel }: { step: Extract<Step, { name: "preview" }>; onConfirm: () => void; onCancel: () => void }) {
  const headingId = useId();
  const { plan } = step;
  const noFiles = plan.notes.length === 0 && plan.texts.length === 0 && plan.files.length === 0;
  const nothingNew = noFiles && plan.links.length === 0 && plan.sources.length === 0;
  const linksHere = linksNotMade(plan);
  const noNotes = nothingNew && plan.alreadyHere === 0 && plan.filesAlreadyHere === 0;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-step-4">
      {step.notice && (
        <Alert role="status">
          <AlertDescription className="text-pretty wrap-anywhere">{step.notice}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col">
        <h2 id={headingId} className="pb-step-2 text-ui font-medium text-balance">
          What will come in
        </h2>
        <SummaryList
          rows={summaryRows(countsOf(plan), false, {
            unresolved: plan.unresolved,
            skipped: leftOutOf(plan.skipped),
            cameIn: cameInOf(plan.skipped),
          })}
        />
        {/* Always in reach under a long summary. Its line is the list's last one, so what scrolls under it is cut cleanly. On a phone it is held over the dock, not under it. */}
        <div className="sticky bottom-(--dock-room) -mt-px flex flex-wrap items-center gap-step-2 border-t bg-background py-step-3">
          {nothingNew ? (
            <>
              <p className="basis-full text-ui text-pretty text-muted-foreground">
                {noNotes ? "There are no Markdown files in this folder." : "Everything in this folder is already here."}
              </p>
              <Button variant="outline" size="tap" onClick={onCancel}>
                Choose another folder
              </Button>
            </>
          ) : (
            <>
              {linksHere > 0 && (
                <p className="basis-full text-ui text-pretty text-muted-foreground">
                  {plural(linksHere, "link is", "links are")} written in files already here but not made in Hone. Importing makes{" "}
                  {linksHere === 1 ? "it" : "them"}.
                </p>
              )}
              <Button size="tap" onClick={onConfirm}>
                {importLabel(plan)}
              </Button>
              <Button variant="ghost" size="tap" onClick={onCancel}>
                Choose another folder
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

const stoppedAt: Record<Phase, string> = {
  markdown: "while bringing in Markdown files",
  links: "while making links",
  sources: "while matching primitives to their sources",
  files: "while sending files",
};

/** The import as it runs, or where it failed: one bar, each kind with its count, and the truth about leaving. */
function Importing({
  step,
  onStop,
  onAgain,
  onStopHere,
}: {
  step: Extract<Step, { name: "importing" | "failed" }>;
  onStop: () => void;
  onAgain: () => void;
  onStopHere: () => void;
}) {
  const { plan, progress } = step;
  const failed = step.name === "failed";
  return (
    <section aria-label="Import progress" className="flex flex-col gap-step-5">
      <ImportProgress plan={plan} progress={progress} />
      {failed ? (
        <>
          <Alert variant="destructive">
            <AlertTitle>The import stopped {stoppedAt[progress.phase]}</AlertTitle>
            <AlertDescription>
              That didn’t save: the connection may have dropped. Check it and try again. It carries on from where it stopped, and
              nothing is brought in twice.
            </AlertDescription>
          </Alert>
          <div className="flex flex-wrap items-center gap-step-2">
            <Button size="tap" onClick={onAgain}>
              Try again
            </Button>
            <Button variant="ghost" size="tap" onClick={onStopHere}>
              Stop here
            </Button>
          </div>
        </>
      ) : (
        <>
          <p role="status" className="text-ui text-pretty text-muted-foreground">
            {progress.stopping
              ? "Stopping. Nothing more is brought in; the links among what is already in are being made first."
              : "Closing this page cuts the import off where it is. Picking the same folder again brings in the rest and makes the links that are missing. To end it early, press Stop."}
          </p>
          <div>
            <Button variant="outline" size="tap" disabled={progress.stopping} onClick={onStop}>
              {progress.stopping ? "Stopping…" : "Stop"}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

/** Where to go and see what came in, and the way back to the start. */
function SeeIt({ onAgain }: { onAgain: () => void }) {
  const quiet = buttonVariants({ variant: "outline", size: "tap" });
  return (
    <div className="flex flex-wrap items-center gap-step-2">
      <nav aria-label="See what came in" className="contents">
        <Link href="/notecards" className={buttonVariants({ size: "tap" })}>
          Open Primitives
        </Link>
        <Link href="/sources" className={quiet}>
          Sources
        </Link>
        <Link href="/tags" className={quiet}>
          Tags
        </Link>
        <Link href="/graph" className={quiet}>
          Graph
        </Link>
      </nav>
      <Button variant="ghost" size="tap" className="md:ms-auto" onClick={onAgain}>
        Import another
      </Button>
    </div>
  );
}

/** Stopped by the writer part way: what came in before it stopped, and the way to bring in the rest. */
function Stopped({ step, onCarryOn, onAgain }: { step: Extract<Step, { name: "stopped" }>; onCarryOn: () => void; onAgain: () => void }) {
  const headingId = useId();
  const { plan, added } = step;
  const totals = totalsOf(plan);
  const rows: SummaryRow[] = [
    { label: "Markdown files", value: `${number(added.notes + added.texts)} of ${number(totals.markdown)} brought in` },
    { label: "Tags", value: `${number(added.tags)} created` },
    { label: "Links", value: `${number(added.links)} of ${number(plan.links.length)} made` },
    ...(totals.files
      ? [{ label: "Images and other files", value: `${number(added.files)} of ${number(totals.files)} brought in${added.files ? `, ${size(added.fileBytes)}` : ""}` }]
      : []),
  ];
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-step-4">
      <div className="flex flex-col">
        <h2 id={headingId} className="pb-step-2 text-ui font-medium text-balance">
          Import stopped
        </h2>
        <SummaryList rows={rows} />
      </div>
      <p className="text-ui text-pretty text-muted-foreground">
        Carry on brings in the rest now, with its links. Picking the same folder another day does the same: what is already here is
        left as it is.
      </p>
      <div className="flex flex-wrap items-center gap-step-2">
        <Button size="tap" onClick={onCarryOn}>
          Carry on
        </Button>
        <Button variant="ghost" size="tap" onClick={onAgain}>
          Import another
        </Button>
      </div>
    </section>
  );
}

function Finished({ step, onAgain }: { step: Extract<Step, { name: "done" }>; onAgain: () => void }) {
  const headingId = useId();
  const { plan, added, leftOut } = step;
  const skipped = [...leftOutOf(plan.skipped), ...leftOut].sort((a, b) => byPath(a.path, b.path));
  // Once it is over the links made are one count, whichever files they are between.
  const counts = { ...countsOf(plan), ...added, linksHere: 0, skipped: skipped.length };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-step-4">
      <div className="flex flex-col">
        <h2 id={headingId} className="pb-step-2 text-ui font-medium text-balance">
          Import finished
        </h2>
        <SummaryList rows={summaryRows(counts, true, { unresolved: plan.unresolved, skipped, cameIn: cameInOf(plan.skipped) })} />
      </div>
      <SeeIt onAgain={onAgain} />
    </section>
  );
}
