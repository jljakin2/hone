import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { FolderCheck } from "@/lib/vault/check";

// What the writer picked, what to pick instead, and, where the right folder
// is inside what they picked, a way to take it without picking again.

type WrongPick = Extract<FolderCheck, { ok: false }>;

/** Past this many vaults, buttons would crowd the page; the names are enough. */
const mostVaultButtons = 5;

const quoted = (name: string) => `“${name}”`;
const lastPart = (path: string) => path.split("/").at(-1)!;

/** A vault's folder name, or its whole path where two vaults share a name. */
function vaultName(vault: string, vaults: string[]) {
  const shared = vaults.filter((other) => lastPart(other) === lastPart(vault)).length > 1;
  return shared ? vault : lastPart(vault);
}

function andList(names: string[]) {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function picked(name: string | null) {
  return name ? `You picked ${quoted(name)}` : "You picked several items";
}

export function wrongPickMessage(check: WrongPick): string {
  switch (check.problem) {
    case "several vaults":
      return `${picked(check.picked)}. It holds ${check.vaults.length} vaults: ${andList(check.vaults.map((vault) => vaultName(vault, check.vaults)))}. Choose one of them.`;
    case "vault inside": {
      const name = lastPart(check.vault);
      const where = check.vault.includes("/") ? `, inside it at ${check.vault}` : ", inside it";
      return `${picked(check.picked)}. Your vault is ${quoted(name)}${where}. Choose ${quoted(name)}.`;
    }
    case "no notes": {
      const none = check.files === 1 ? "1 file, and it is not" : `${check.files} files, and none is`;
      // With no folder around them, the files are what was picked.
      const what = check.picked ? `${picked(check.picked)}: ${none}` : `You picked ${none}`;
      return `${what} a Markdown note. Choose your vault: the folder with your vault’s name.`;
    }
  }
}

/** The vaults the writer can take straight from what they picked. */
function vaultsToTake(check: WrongPick): string[] {
  if (check.problem === "vault inside") return [check.vault];
  if (check.problem === "several vaults" && check.vaults.length <= mostVaultButtons) return check.vaults;
  return [];
}

export function WrongPickAlert({ check, onTake }: { check: WrongPick; onTake: (vault: string) => void }) {
  const vaults = vaultsToTake(check);
  return (
    <Alert>
      {/* Folder names can be long and unbroken; they wrap rather than widen the page. */}
      <AlertDescription className="text-pretty wrap-anywhere">{wrongPickMessage(check)}</AlertDescription>
      {vaults.length > 0 && (
        <div className="mt-2 flex min-w-0 flex-wrap gap-2">
          {vaults.map((vault) => {
            const label = `Bring in ${quoted(vaultName(vault, vaults))} only`;
            return (
              <Button key={vault} variant="outline" size="sm" className="max-w-full" title={label} aria-label={label} onClick={() => onTake(vault)}>
                <span className="min-w-0 truncate">{label}</span>
              </Button>
            );
          })}
        </div>
      )}
    </Alert>
  );
}

export function partOfAVaultNotice({ picked, links, missing }: { picked: string | null; links: number; missing: number }) {
  const name = picked ? quoted(picked) : "this folder";
  return `${picked ? `You picked ${name}. It` : "This folder"} has no .obsidian folder, and ${missing} of its ${links} links point to notes outside it, so it may be a folder inside your vault. To bring in the whole vault, choose the folder that holds ${name}.`;
}
