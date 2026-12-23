"use client";

import { FolderOpenIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { createClient } from "@/lib/supabase/client";
import { getImportState, importFiles, importLinks, importNotes, importSources, importTexts } from "@/lib/vault/actions";
import { linkBatches, linksPerBatch, noteBatches, textBatches, type NoteRow } from "@/lib/vault/batches";
import { checkFolder, countLinks, looksLikePartOfAVault, narrowToVault, type FolderCheck } from "@/lib/vault/check";
import { familyOf, fileBucket, fileKind, sendFile, size, type Family, type FileRow, type PlannedFile } from "@/lib/vault/files";
import { filesFromDrop, filesFromList } from "@/lib/vault/folder";
import { planImport, readVault, type ImportPlan, type Skipped, type VaultFile } from "@/lib/vault/plan";
import { byPath } from "@/lib/vault/resolve";
import { countShelves } from "@/lib/vault/shelf-counts";
import type { VaultText } from "@/lib/vault/sort";
import { cn } from "@/lib/utils";

import { useDevice } from "./device";
import { LeftOut, number, SummaryList, summaryRows } from "./import-summary";
import { NeedsAComputer, QuickSteps, WhereIsMyVault } from "./vault-guide";
import { partOfAVaultNotice, WrongPickAlert } from "./wrong-pick";

type Added = { notes: number; tags: number; links: number; files: number; fileBytes: number };

/** Files sent at once. Each group is recorded before the next is sent. */
const filesAtOnce = 4;

/** Where a run got to, so Try again carries on from the batch that failed. */
type Run = {
  texts: VaultText[][];
  notes: NoteRow[][];
  links: [string, string][][];
  sources: [string, string, string][][];
  files: PlannedFile[];
  next: { texts: number; notes: number; links: number; sources: number; files: number };
  added: Added;
  /** Images found unreadable on the way, each with why. */
  leftOut: Skipped[];
};

/** How far an import has got, said in words and, for images, as a share of their bytes. */
type Progressed = { text: string; share?: number };

type Load = () => VaultFile[] | Promise<VaultFile[]>;

type Step =
  | { name: "pick"; error?: string }
  | { name: "reading" }
  | { name: "wrong"; check: Extract<FolderCheck, { ok: false }>; files: VaultFile[] }
  | { name: "preview"; plan: ImportPlan; notice?: string }
  | { name: "importing"; plan: ImportPlan; notice?: string; progress: Progressed }
  | { name: "failed"; plan: ImportPlan; notice?: string }
  | { name: "done"; plan: ImportPlan; added: Added; leftOut: Skipped[] };

function countsOf(plan: ImportPlan) {
  return {
    shelves: countShelves(plan.notes, plan.texts),
    texts: plan.texts.length,
    notes: plan.notes.length,
    alreadyHere: plan.alreadyHere,
    tags: plan.newTags.length,
    links: plan.links.length,
    unresolved: plan.unresolved.length,
    skipped: plan.skipped.length,
    files: plan.files.length,
    fileBytes: plan.fileBytes,
    filesAlreadyHere: plan.filesAlreadyHere,
    families: familiesIn(plan.files),
  };
}

/** How many of the files are images, videos, PDFs and audio, by their names. */
function familiesIn(files: PlannedFile[]): Record<Family, number> {
  const counts: Record<Family, number> = { image: 0, video: 0, pdf: 0, audio: 0 };
  for (const file of files) {
    const kind = fileKind(file.path);
    if (kind && "type" in kind) counts[familyOf(kind.type)]++;
  }
  return counts;
}

function plural(n: number, one: string, many: string) {
  return `${number(n)} ${n === 1 ? one : many}`;
}

/** "Import 4 Markdown files", "Import 12 images" or "Import 4 Markdown files, 12 images, 2 videos and 1 PDF". */
function importLabel({ notes: { length: notes }, texts, sources, files }: ImportPlan): string {
  if (!notes && !texts.length && !files.length) return `Match ${plural(sources.length, "primitive to its source", "primitives to their sources")}`;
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

/** "Files 34 of 120, 12.3 MB of 80.1 MB". */
function filesProgress(files: number, of: number, bytes: number, ofBytes: number): Progressed {
  return {
    text: `Files ${number(files)} of ${number(of)}, ${size(bytes)} of ${size(ofBytes)}`,
    share: ofBytes ? bytes / ofBytes : files / of,
  };
}

/**
 * Pick a folder, see what it will bring in, confirm, see what came in.
 * Nothing is saved until the writer confirms, and a folder that is not a
 * vault is named for what it is before anything is read.
 */
export function VaultImport({ children }: { children?: React.ReactNode }) {
  const [step, setStep] = useState<Step>({ name: "pick" });
  const run = useRef<Run | null>(null);
  const workspace = useRef("");
  const headingId = useId();
  const device = useDevice();

  async function read(load: Load) {
    setStep({ name: "reading" });
    try {
      const files = await load();
      if (!files.length) return setStep({ name: "pick", error: "That folder is empty." });
      const check = checkFolder(files.map((file) => file.path));
      if (!check.ok) return setStep({ name: "wrong", check, files });
      const [vault, here] = await Promise.all([readVault(files), getImportState()]);
      workspace.current = here.workspace;
      const plan = planImport(vault, here);
      const links = { links: countLinks(vault.notes), missing: plan.unresolved.length };
      const notice = looksLikePartOfAVault({ vaultAtTop: check.vaultAtTop, ...links })
        ? partOfAVaultNotice({ picked: check.picked, ...links })
        : undefined;
      setStep({ name: "preview", plan, notice });
    } catch {
      setStep({ name: "pick", error: "That folder could not be read. Try again." });
    }
  }

  async function start(plan: ImportPlan, notice?: string) {
    run.current ??= {
      texts: textBatches(plan.texts),
      notes: noteBatches(plan.notes),
      links: linkBatches(plan.links),
      sources: linkBatches(plan.sources),
      files: plan.files,
      next: { texts: 0, notes: 0, links: 0, sources: 0, files: 0 },
      added: { notes: 0, tags: 0, links: 0, files: 0, fileBytes: 0 },
      leftOut: [],
    };
    const current = run.current;
    const failed = () => setStep({ name: "failed", plan, notice });

    try {
      // Tag files first, so a tag is spelled as its file is.
      for (; current.next.texts < current.texts.length; current.next.texts++) {
        setStep({ name: "importing", plan, notice, progress: { text: "Bringing in tags…" } });
        const result = await importTexts(current.texts[current.next.texts]);
        if ("error" in result) return failed();
        current.added.tags += result.tags;
      }
      for (; current.next.notes < current.notes.length; current.next.notes++) {
        const sent = current.notes.slice(0, current.next.notes).flat().length;
        const text = `Bringing in Markdown files… ${number(plan.texts.length + sent)} of ${number(plan.texts.length + plan.notes.length)}`;
        setStep({ name: "importing", plan, notice, progress: { text } });
        const result = await importNotes(current.notes[current.next.notes]);
        if ("error" in result) return failed();
        current.added.notes += result.notes;
        current.added.tags += result.tags;
      }
      for (; current.next.links < current.links.length; current.next.links++) {
        const sent = current.next.links * linksPerBatch;
        const text = `Making links… ${number(sent)} of ${number(plan.links.length)}`;
        setStep({ name: "importing", plan, notice, progress: { text } });
        const result = await importLinks(current.links[current.next.links]);
        if ("error" in result) return failed();
        current.added.links += result.links;
      }
      for (; current.next.sources < current.sources.length; current.next.sources++) {
        setStep({ name: "importing", plan, notice, progress: { text: "Matching primitives to their sources…" } });
        const result = await importSources(current.sources[current.next.sources]);
        if (result.error) return failed();
      }
      if (current.files.length) {
        const bucket = createClient().storage.from(fileBucket);
        const total = plan.fileBytes;
        const bytesBefore = (index: number) => current.files.slice(0, index).reduce((sum, file) => sum + file.size, 0);
        for (; current.next.files < current.files.length; current.next.files += filesAtOnce) {
          const start = current.next.files;
          const group = current.files.slice(start, start + filesAtOnce);
          let done = 0;
          let bytes = bytesBefore(start);
          const show = () =>
            setStep({ name: "importing", plan, notice, progress: filesProgress(start + done, current.files.length, bytes, total) });
          show();
          const sent = await Promise.all(
            group.map(async (file) => {
              const result = await sendFile(bucket, workspace.current, file);
              done++;
              bytes += file.size;
              show();
              return { file, result };
            }),
          );
          if (sent.some(({ result }) => "failed" in result)) return failed();
          const rows: FileRow[] = sent.flatMap(({ result }) => ("row" in result ? [result.row] : []));
          if (rows.length) {
            const recorded = await importFiles(rows);
            if ("error" in recorded) return failed();
            current.added.files += recorded.files;
            current.added.fileBytes += rows.reduce((sum, row) => sum + row.bytes, 0);
          }
          for (const { file, result } of sent) {
            if ("skipped" in result) current.leftOut.push({ path: file.path, reason: result.skipped });
          }
        }
      }
    } catch {
      return failed();
    }

    run.current = null;
    setStep({ name: "done", plan, added: current.added, leftOut: current.leftOut });
  }

  function again() {
    run.current = null;
    setStep({ name: "pick" });
  }

  function body() {
    switch (step.name) {
      case "pick":
      case "reading":
      case "wrong":
        if (device?.phone && !device.canPickFolder) return <NeedsAComputer />;
        return (
          <div className="flex flex-col gap-5">
            <QuickSteps device={device} />
            <FolderPicker reading={step.name === "reading"} phone={device?.phone ?? false} onFiles={read} />
            {step.name === "pick" && step.error && (
              <Alert variant="destructive">
                <AlertDescription>{step.error}</AlertDescription>
              </Alert>
            )}
            {step.name === "wrong" && (
              <WrongPickAlert check={step.check} onTake={(vault) => read(() => narrowToVault(step.files, vault))} />
            )}
            {!device?.phone && <WhereIsMyVault device={device} />}
          </div>
        );
      case "preview":
      case "importing":
      case "failed":
        return <Preview step={step} onConfirm={() => start(step.plan, step.notice)} onCancel={again} />;
      case "done":
        return <Finished plan={step.plan} added={step.added} leftOut={step.leftOut} onAgain={again} />;
    }
  }

  // Leaving the page stops an import part way; the browser asks first.
  const importing = step.name === "importing";
  useEffect(() => {
    if (!importing) return;
    const stay = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [importing]);

  // The whole page takes a dropped folder, sidebar and margins included, not only the box.
  const picking = step.name === "pick" || step.name === "wrong";
  const readRef = useRef(read);
  useEffect(() => {
    readRef.current = read;
  });
  useEffect(() => {
    // Only files: dragging selected text or a link around the page is left to the browser.
    const files = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const over = (event: DragEvent) => {
      if (files(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!files(event)) return;
      event.preventDefault();
      const { items } = event.dataTransfer!;
      if (picking) readRef.current(() => filesFromDrop(items));
    };
    document.addEventListener("dragover", over);
    document.addEventListener("drop", drop);
    return () => {
      document.removeEventListener("dragover", over);
      document.removeEventListener("drop", drop);
    };
  }, [picking]);

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 id={headingId} className="text-xl font-semibold tracking-tight">
          Import a vault
        </h1>
        <p className="text-sm text-muted-foreground text-pretty">
          Bring in a folder of Markdown files, such as an Obsidian vault. Nothing is saved until you confirm.
        </p>
      </div>
      {picking && children}
      {body()}
    </section>
  );
}

function FolderPicker({ reading, phone, onFiles }: { reading: boolean; phone: boolean; onFiles: (load: Load) => void }) {
  const [over, setOver] = useState(false);
  const inputId = useId();
  // Until the page is interactive a picked folder would go nowhere, so the
  // input only exists once it can be read.
  const interactive = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  return (
    <div
      onDragOver={() => setOver(true)}
      onDragLeave={() => setOver(false)}
      onDrop={() => setOver(false)}
      className={cn(
        "flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center",
        over && "border-foreground bg-muted",
      )}
    >
      <FolderOpenIcon aria-hidden="true" strokeWidth={1.5} className="size-6 text-muted-foreground" />
      {reading ? (
        <p role="status" className="text-sm text-muted-foreground">
          Reading the folder…
        </p>
      ) : (
        <>
          {!phone && <p className="text-sm text-pretty">Drop a folder here, or</p>}
          {/* The label is the button, so the browser's own folder picker opens. */}
          <label
            htmlFor={inputId}
            className={cn(buttonVariants({ variant: "outline" }), "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50")}
          >
            Choose a folder
            {interactive && (
              <input
                id={inputId}
                type="file"
                multiple
                className="sr-only"
                // Lets the browser pick a whole folder. React's types do not name it.
                {...{ webkitdirectory: "" }}
                onChange={(event) => {
                  const { files } = event.target;
                  onFiles(() => filesFromList(files ?? []));
                }}
              />
            )}
          </label>
        </>
      )}
    </div>
  );
}

function Preview({
  step,
  onConfirm,
  onCancel,
}: {
  step: Extract<Step, { name: "preview" | "importing" | "failed" }>;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const headingId = useId();
  const { plan } = step;
  const nothingNew = plan.notes.length === 0 && plan.texts.length === 0 && plan.files.length === 0 && plan.sources.length === 0;
  const noNotes = nothingNew && plan.alreadyHere === 0 && plan.filesAlreadyHere === 0;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      {step.notice && (
        <Alert role="status">
          <AlertDescription className="text-pretty wrap-anywhere">{step.notice}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-3">
        <h2 id={headingId} className="text-sm font-medium text-balance">
          What will come in
        </h2>
        <SummaryList rows={summaryRows(countsOf(plan), false)} />
      </div>

      {step.name === "failed" ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertDescription>
              That didn&apos;t save. Try again to carry on from where it stopped; nothing is brought in twice.
            </AlertDescription>
          </Alert>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={onConfirm}>Try again</Button>
            <Button variant="ghost" onClick={onCancel}>
              Choose another folder
            </Button>
          </div>
        </div>
      ) : step.name === "importing" ? (
        <div className="flex flex-col gap-2">
          <p role="status" className="text-sm text-muted-foreground tabular-nums">
            {step.progress.text}
          </p>
          {step.progress.share !== undefined && (
            <Progress value={Math.round(step.progress.share * 100)} aria-label="Files sent" />
          )}
          <p className="text-sm text-muted-foreground text-pretty">Keep this page open until it finishes.</p>
        </div>
      ) : nothingNew ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground text-pretty">
            {noNotes ? "There are no Markdown files in this folder." : "Everything in this folder is already here."}
          </p>
          <Button variant="outline" onClick={onCancel}>
            Choose another folder
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onConfirm}>{importLabel(plan)}</Button>
          <Button variant="ghost" onClick={onCancel}>
            Choose another folder
          </Button>
        </div>
      )}

      <LeftOut unresolved={plan.unresolved} skipped={plan.skipped} />
    </section>
  );
}

function Finished({
  plan,
  added,
  leftOut,
  onAgain,
}: {
  plan: ImportPlan;
  added: Added;
  leftOut: Skipped[];
  onAgain: () => void;
}) {
  const headingId = useId();
  const skipped = [...plan.skipped, ...leftOut].sort((a, b) => byPath(a.path, b.path));
  const counts = {
    ...countsOf(plan),
    ...added,
    // A note or image another tab brought in meanwhile was left alone, like one already here.
    alreadyHere: plan.alreadyHere + plan.notes.length - added.notes,
    filesAlreadyHere: plan.filesAlreadyHere + plan.files.length - leftOut.length - added.files,
    skipped: skipped.length,
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h2 id={headingId} className="text-sm font-medium">
          Import finished
        </h2>
        <SummaryList rows={summaryRows(counts, true)} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/notecards" className={buttonVariants()}>
          Open Primitives
        </Link>
        <Button variant="ghost" onClick={onAgain}>
          Import another folder
        </Button>
      </div>
      <LeftOut unresolved={plan.unresolved} skipped={skipped} />
    </section>
  );
}
