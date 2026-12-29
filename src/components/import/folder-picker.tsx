"use client";

import { FolderOpenIcon } from "lucide-react";
import { useId, useSyncExternalStore } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { filesFromList } from "@/lib/vault/folder";
import type { VaultFile } from "@/lib/vault/plan";

import { number } from "./import-summary";

export type Load = () => VaultFile[] | Promise<VaultFile[]>;

/**
 * The page's one action: a place to drop the vault's folder, with the button
 * that opens the browser's own folder picker. While a folder is dragged
 * anywhere over the page it says so, since the whole page takes the drop.
 */
export function FolderPicker({
  reading,
  phone,
  over,
  onFiles,
}: {
  /** A folder is being read: how many files it holds, once that is known. */
  reading: false | { files?: number };
  phone: boolean;
  /** A folder is being dragged over the page. */
  over: boolean;
  onFiles: (load: Load) => void;
}) {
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
      className={cn(
        "flex min-h-44 flex-col items-center justify-center gap-step-3 rounded-lg border border-dashed px-step-5 py-step-6 text-center transition-colors motion-reduce:transition-none",
        over && "border-foreground bg-muted",
      )}
    >
      <FolderOpenIcon aria-hidden="true" strokeWidth={1.5} className="size-6 text-muted-foreground" />
      {reading ? (
        <p role="status" className="text-ui text-pretty text-muted-foreground tabular-nums">
          {reading.files ? `Reading ${number(reading.files)} ${reading.files === 1 ? "file" : "files"}…` : "Reading the folder…"}
        </p>
      ) : (
        <>
          {!phone && <p className="text-ui text-pretty">{over ? "Drop it anywhere on this page" : "Drop your vault’s folder here, or"}</p>}
          {/* The label is the button, so the browser's own folder picker opens. */}
          <label
            htmlFor={inputId}
            className={cn(buttonVariants({ size: "tap" }), "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50")}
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

const does: [string, string][] = [
  [
    "Folders",
    "A file in a Sources, Primitives, Atomic Essays or Inbox folder goes to that place in Hone. A file anywhere else comes in as a primitive.",
  ],
  ["Tags", "Tags in a file’s frontmatter, #tags in its text and the files in a Tags folder come in as tags. A tag you already have is used, not made twice."],
  ["Links", "A [[link]] to another file in the folder becomes a link. One to a file that is not there stays in the text and is listed."],
  ["Images", "Images, videos, PDFs and audio come in unchanged, and show where a file embeds them."],
  ["Already here", "A file already here is left exactly as it is, so the same folder can be brought in again for what is new, and for any link an earlier import did not make."],
];

/** What an import does with each part of a vault, said once, quietly, before anything is picked. */
export function WhatHoneDoes() {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col">
      <h2 id={id} className="pb-step-2 text-ui font-medium text-balance">
        What Hone does with it
      </h2>
      <dl className="flex flex-col text-ui">
        {does.map(([what, how]) => (
          <div key={what} className="flex gap-x-step-4 gap-y-step-1 border-t py-step-2 max-md:flex-col">
            <dt className="w-24 shrink-0">{what}</dt>
            <dd className="min-w-0 text-pretty text-muted-foreground">{how}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
