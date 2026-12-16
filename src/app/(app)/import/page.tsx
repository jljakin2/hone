import type { Metadata } from "next";

import { VaultImport } from "@/components/import/vault-import";

export const metadata: Metadata = { title: "Import notes · Hone" };

export default function ImportPage() {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Import notes</h1>
        <p className="text-sm text-muted-foreground text-pretty">
          Bring in a folder of Markdown notes, such as an Obsidian vault. Nothing is saved until you confirm.
        </p>
      </div>
      <VaultImport />
    </>
  );
}
