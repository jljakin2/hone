"use client";

import { FolderOpenIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { getImportState, importLinks, importNotes } from "@/lib/vault/actions";
import { linkBatches, linksPerBatch, noteBatches, type NoteRow } from "@/lib/vault/batches";
import { checkFolder, countLinks, looksLikePartOfAVault, narrowToVault, type FolderCheck } from "@/lib/vault/check";
import { filesFromDrop, filesFromList } from "@/lib/vault/folder";
import { planImport, readVault, type ImportPlan, type VaultFile } from "@/lib/vault/plan";
import { cn } from "@/lib/utils";

import { useDevice } from "./device";
import { LeftOut, number, SummaryList, summaryRows } from "./import-summary";
import { NeedsAComputer, QuickSteps, WhereIsMyVault } from "./vault-guide";
import { partOfAVaultNotice, WrongPickAlert } from "./wrong-pick";

type Added = { notes: number; tags: number; links: number };

/** Where a run got to, so Try again carries on from the batch that failed. */
type Run = {
  notes: NoteRow[][];
  links: [string, string][][];
  next: { notes: number; links: number };
  added: Added;
};

type Load = () => VaultFile[] | Promise<VaultFile[]>;

type Step =
  | { name: "pick"; error?: string }
  | { name: "reading" }
  | { name: "wrong"; check: Extract<FolderCheck, { ok: false }>; files: VaultFile[] }
  | { name: "preview"; plan: ImportPlan; notice?: string }
  | { name: "importing"; plan: ImportPlan; notice?: string; progress: string }
  | { name: "failed"; plan: ImportPlan; notice?: string }
  | { name: "done"; plan: ImportPlan; added: Added };

function countsOf(plan: ImportPlan) {
  return {
    notes: plan.notes.length,
    alreadyHere: plan.alreadyHere,
    tags: plan.newTags.length,
    links: plan.links.length,
    unresolved: plan.unresolved.length,
    skipped: plan.skipped.length,
  };
}

/**
 * Pick a folder, see what it will bring in, confirm, see what came in.
 * Nothing is saved until the writer confirms, and a folder that is not a
 * vault is named for what it is before anything is read.
 */
export function VaultImport() {
  const [step, setStep] = useState<Step>({ name: "pick" });
  const run = useRef<Run | null>(null);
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
      notes: noteBatches(plan.notes),
      links: linkBatches(plan.links),
      next: { notes: 0, links: 0 },
      added: { notes: 0, tags: 0, links: 0 },
    };
    const current = run.current;
    const failed = () => setStep({ name: "failed", plan, notice });

    try {
      for (; current.next.notes < current.notes.length; current.next.notes++) {
        const sent = current.notes.slice(0, current.next.notes).flat().length;
        setStep({ name: "importing", plan, notice, progress: `Bringing in notes… ${number(sent)} of ${number(plan.notes.length)}` });
        const result = await importNotes(current.notes[current.next.notes]);
        if ("error" in result) return failed();
        current.added.notes += result.notes;
        current.added.tags += result.tags;
      }
      for (; current.next.links < current.links.length; current.next.links++) {
        const sent = current.next.links * linksPerBatch;
        setStep({ name: "importing", plan, notice, progress: `Linking notes… ${number(sent)} of ${number(plan.links.length)}` });
        const result = await importLinks(current.links[current.next.links]);
        if ("error" in result) return failed();
        current.added.links += result.links;
      }
    } catch {
      return failed();
    }

    run.current = null;
    setStep({ name: "done", plan, added: current.added });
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
        return <Finished plan={step.plan} added={step.added} onAgain={again} />;
    }
  }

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
          Import notes
        </h1>
        <p className="text-sm text-muted-foreground text-pretty">
          Bring in a folder of Markdown notes, such as an Obsidian vault. Nothing is saved until you confirm.
        </p>
      </div>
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
  const nothingNew = plan.notes.length === 0;
  const noNotes = nothingNew && plan.alreadyHere === 0;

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
        <p role="status" className="text-sm text-muted-foreground">
          {step.progress}
        </p>
      ) : nothingNew ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground text-pretty">
            {noNotes ? "There are no Markdown notes in this folder." : "Everything in this folder is already here."}
          </p>
          <Button variant="outline" onClick={onCancel}>
            Choose another folder
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onConfirm}>
            Import {number(plan.notes.length)} {plan.notes.length === 1 ? "note" : "notes"}
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Choose another folder
          </Button>
        </div>
      )}

      <LeftOut unresolved={plan.unresolved} skipped={plan.skipped} />
    </section>
  );
}

function Finished({ plan, added, onAgain }: { plan: ImportPlan; added: Added; onAgain: () => void }) {
  const headingId = useId();
  const counts = {
    ...countsOf(plan),
    ...added,
    // A note another tab brought in meanwhile was left alone, like one already here.
    alreadyHere: plan.alreadyHere + plan.notes.length - added.notes,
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
          Open Notecards
        </Link>
        <Button variant="ghost" onClick={onAgain}>
          Import another folder
        </Button>
      </div>
      <LeftOut unresolved={plan.unresolved} skipped={plan.skipped} />
    </section>
  );
}
