import type { Metadata } from "next";

import { VaultExport } from "@/components/export/vault-export";

export const metadata: Metadata = { title: "Export a vault · Hone" };

export default function ExportPage() {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Export a vault</h1>
        <p className="text-sm text-muted-foreground text-pretty">
          Take your sources, primitives, captures and the atomic essays from your vault out as a folder of Markdown
          files, with tags and links written the way an Obsidian vault writes them. Atomic essays written in Hone are
          not in it.
        </p>
      </div>
      <VaultExport />
    </>
  );
}
