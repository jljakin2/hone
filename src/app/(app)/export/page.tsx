import type { Metadata } from "next";

import { VaultExport } from "@/components/export/vault-export";
import { exportLine, exportTitle, PageHead } from "@/components/import/page-head";
import { Page } from "@/components/shell/page";

export const metadata: Metadata = { title: "Export a vault · Hone" };

export default function ExportPage() {
  return (
    <Page type="document" heading={false} title="Export">
      <div className="flex flex-col gap-step-6">
        <PageHead title={exportTitle}>{exportLine}</PageHead>
        <VaultExport />
      </div>
    </Page>
  );
}
