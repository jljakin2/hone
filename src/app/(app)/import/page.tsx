import type { Metadata } from "next";
import { Suspense } from "react";

import { SortNotes } from "@/components/import/sort-notes";
import { VaultImport } from "@/components/import/vault-import";
import { getWaitingToSort } from "@/lib/vault/actions";

export const metadata: Metadata = { title: "Import a vault · Hone" };

export default function ImportPage() {
  return (
    <VaultImport>
      <Suspense>
        <WaitingToSort />
      </Suspense>
    </VaultImport>
  );
}

/** The re-sort, for notes that came in before Hone read a vault's folders. */
async function WaitingToSort() {
  return <SortNotes waiting={await getWaitingToSort()} />;
}
