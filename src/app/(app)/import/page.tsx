import type { Metadata } from "next";
import { Suspense } from "react";

import { VaultImport } from "@/components/import/vault-import";
import { VaultShelves } from "@/components/import/vault-shelves";
import { getVaultShelves } from "@/lib/vault/actions";

export const metadata: Metadata = { title: "Import a vault · Hone" };

export default function ImportPage() {
  return (
    <VaultImport>
      <Suspense>
        <Sorted />
      </Suspense>
    </VaultImport>
  );
}

/** Where the vault's files are now. */
async function Sorted() {
  return <VaultShelves shelves={await getVaultShelves()} />;
}
