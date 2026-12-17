import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

const signedInAs = vi.fn();
vi.mock("@/lib/supabase/signed-in", () => ({ signedInAs: (writer: string) => signedInAs(writer) }));

const { POST } = await import("./route");

const id = "0b5b1a2c-3d4e-4f60-8a7b-9c8d7e6f5a4b";
const fields = { title: "Paper first", kind: "idea", source: "", body: "Start" };

function request(sent: unknown, origin: string | null = "https://hone.test") {
  return new Request("https://hone.test/note-save", {
    method: "POST",
    headers: origin ? { origin, "content-type": "application/json" } : { "content-type": "application/json" },
    body: typeof sent === "string" ? sent : JSON.stringify(sent),
  });
}

beforeEach(() => signedInAs.mockReset());

describe("saving a note as it is typed", () => {
  it("saves the note for the writer who typed it", async () => {
    const { client, callsTo } = fakeSupabase({ notes: { data: [{ id }] } });
    signedInAs.mockResolvedValue(client);
    const response = await POST(request({ writer: "user-1", id, fields }));
    expect(await response.json()).toEqual({});
    expect(signedInAs).toHaveBeenCalledWith("user-1");
    expect(callsTo("notes", "update")).toHaveLength(1);
  });

  it("takes saves only from this site's own pages, and says sending again will not help", async () => {
    const elsewhere = await POST(request({ writer: "user-1", id, fields }, "https://elsewhere.test"));
    expect(elsewhere.status).toBe(403);
    expect(await elsewhere.json()).toMatchObject({ refused: true });
    expect((await POST(request({ writer: "user-1", id, fields }, null))).status).toBe(403);
    // A sandboxed page sends the origin "null".
    expect((await POST(request({ writer: "user-1", id, fields }, "null"))).status).toBe(403);
    expect(signedInAs).not.toHaveBeenCalled();
  });

  it("turns away anything that is not a whole note", async () => {
    expect((await POST(request("{not json"))).status).toBe(400);
    expect((await POST(request({ writer: "user-1", id, fields: { ...fields, kind: "poem" } }))).status).toBe(400);
    expect((await POST(request({ id, fields }))).status).toBe(400);
    expect(signedInAs).not.toHaveBeenCalled();
  });

  it("keeps nothing once someone else is signed in", async () => {
    signedInAs.mockResolvedValue(null);
    const response = await POST(request({ writer: "user-1", id, fields }));
    expect(await response.json()).toEqual({
      error: "Someone else is signed in now, so this was not kept.",
      refused: true,
    });
  });
});
