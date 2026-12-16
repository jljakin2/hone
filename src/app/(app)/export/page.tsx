import type { Metadata } from "next";

import { VaultExport } from "@/components/export/vault-export";

export const metadata: Metadata = { title: "Export notes · Hone" };

export default function ExportPage() {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Export notes</h1>
        <p className="text-sm text-muted-foreground text-pretty">
          Take every note in this workspace out as a folder of Markdown files, with tags and links written the way an
          Obsidian vault writes them.
        </p>
      </div>
      <VaultExport />
    </>
  );
}
