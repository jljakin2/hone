import type { Metadata } from "next";

import { VaultImport } from "@/components/import/vault-import";

export const metadata: Metadata = { title: "Import notes · Hone" };

export default function ImportPage() {
  return <VaultImport />;
}
