import { AppFrame } from "@/components/app-frame/app-frame";
import { VaultSorted } from "@/components/import/vault-sorted";

/** Every signed-in page sits in the app frame, behind the vault's sort. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppFrame>
      <VaultSorted>{children}</VaultSorted>
    </AppFrame>
  );
}
