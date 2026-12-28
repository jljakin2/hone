// @vitest-environment node
import { expect, it } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import { withSharedFacts } from "./shared-facts";
import type { SuggestedLink } from "./suggested-links";

it("quotes a word only where both notes' own words have it, not one's Source section", async () => {
  const row = (id: string, body: string, source_path: string | null) => ({
    id, title: id, body, source: null, source_path, scaffold: null, source_id: null, tags: [], links_a: [], links_b: [],
  });
  const facts = async (path: string | null) => {
    const { client } = fakeSupabase({
      notes: {
        data: [
          row("open", "2022-07-14\nTags: #harvest\n# open\nGraft onto rootstock before winter.\n", path),
          row("other", "2022-07-15\nTags: #harvest\n# other\nPrune before winter.\n\n# ℹ️ Source\nThe Rootstock Handbook\nA rootstock talk\n", path),
        ],
      },
    });
    const [found] = await withSharedFacts(client, "open", [{ id: "other" } as SuggestedLink]);
    return found.shares;
  };
  expect(await facts("Ideas/other.md")).toEqual(["Both say “winter”"]);
  expect(await facts(null)).toEqual(["Both say “winter”"]);
});
