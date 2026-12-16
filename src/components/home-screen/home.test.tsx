import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

let fake = fakeSupabase();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));

const { Home, HomeSkeleton } = await import("./home");

afterEach(cleanup);

const piece = { id: "p1", claim: "Think on paper first", updated_at: "2026-12-16T00:00:00Z", ideas: [], notes: [{ count: 1 }], cards: [], paragraphs: [] };

describe("Home", () => {
  it("reads the essays, the inbox and the recent notes for the writer's home", async () => {
    fake = fakeSupabase({
      pieces: { data: [piece] },
      notes: [
        { data: null, count: 1 },
        { data: [{ id: "n9", title: "Heard on the train", kind: null, created_at: "2026-12-15T00:00:00Z", tags: [] }] },
        { data: [{ id: "n1", title: "Paper beats screens", kind: "idea", updated_at: "2026-12-16T00:00:00Z" }] },
      ],
    });
    render(await Home());

    expect(screen.getByRole("link", { name: "Continue at Gather" }).getAttribute("href")).toBe("/pieces/p1/gather");
    expect(screen.getByRole("region", { name: "Inbox · 1 waiting" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Paper beats screens/ })).toBeTruthy();
  });

  it("gives a writer with nothing yet a first step", async () => {
    fake = fakeSupabase({ pieces: { data: [] }, notes: [{ data: null, count: 0 }, { data: [] }, { data: [] }] });
    render(await Home());

    expect(screen.getByRole("heading", { name: "Start with a thought" })).toBeTruthy();
  });

  it("holds the shape of home while it loads, hidden from screen readers", () => {
    const { container } = render(<HomeSkeleton />);
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
});
