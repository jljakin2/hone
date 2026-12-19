import type { EmbedSource } from "@/lib/editor/embeds";
import { resolveEmbeds } from "@/lib/vault/actions";
import type { OpenedEmbeds } from "@/lib/vault/embeds";

/**
 * The vault images a note embeds, found from where the note sat in the vault,
 * or from its top; `opened`, those the page signed as it opened the note.
 */
export function vaultImages(notePath: string | null, opened: OpenedEmbeds | null = null): EmbedSource {
  return {
    scope: notePath ?? "",
    opened,
    resolve: async (targets) => (await resolveEmbeds(notePath, targets)).files,
  };
}
