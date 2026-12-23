import { describe, expect, it } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import { listPile } from "./pile";

describe("listPile", () => {
  it("reads one capture alone, for its own page", async () => {
    const { client, callsTo } = fakeSupabase({ notes: { data: [] } });
    await listPile(client, { id: "n9" });
    expect(callsTo("notes", "eq").map((call) => call.args)).toEqual([
      ["in_inbox", true],
      ["id", "n9"],
    ]);
  });
});
