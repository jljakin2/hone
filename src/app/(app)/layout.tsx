import { AppFrame } from "@/components/app-frame/app-frame";
import { VaultSorted } from "@/components/import/vault-sorted";
import { KeptWords } from "@/components/saving/kept-words";

/** Every signed-in page sits in the app frame, behind the vault's sort. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppFrame>
      <VaultSorted>{children}</VaultSorted>
      {/* Whether the writer's words are saved, said in one place on every page. */}
      <KeptWords />
    </AppFrame>
  );
}
