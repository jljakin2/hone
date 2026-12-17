import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { PieceSummary } from "@/lib/pieces/queries";

import { FirstSteps, HomeView } from "./home-view";

afterEach(cleanup);

const piece = (over: Partial<PieceSummary>): PieceSummary => ({
  id: "p1",
  claim: "Think on paper first",
  updatedAt: "2026-12-16T09:00:00Z",
  ideaCount: 3,
  noteCount: 1,
  step: "Arrange",
  ...over,
});

const inboxNote = { id: "n9", title: "Heard on the train", kind: null, createdAt: "2026-12-15T09:00:00Z", tags: [] };

describe("HomeView", () => {
  it("leads with the essay to continue, at the step it is on, and links each other essay to its step", () => {
    render(
      <HomeView
        pieces={[piece({}), piece({ id: "p2", claim: "", step: "Gather", updatedAt: "2026-12-14T09:00:00Z" })]}
        inbox={{ count: 4, notes: [inboxNote] }}
        recent={[{ id: "n1", title: "Paper beats screens", kind: "idea", updatedAt: "2026-12-16T08:00:00Z" }]}
      />,
    );

    const next = screen.getByRole("region", { name: "Continue" });
    expect(within(next).getByRole("heading", { name: "Think on paper first" }).className).toContain("line-clamp-3");
    expect(next.textContent).toContain("Arrange · edited 16 Dec");
    expect(within(next).getByRole("link", { name: "Continue at Arrange" }).getAttribute("href")).toBe("/pieces/p1/arrange");

    const essays = screen.getByRole("region", { name: "Essays in progress" });
    const other = within(essays).getByRole("link", { name: /No claim yet/ });
    expect(other.getAttribute("href")).toBe("/pieces/p2/gather");
    expect(other.textContent).toContain("Gather");
    expect(within(essays).getByRole("link", { name: "All essays" }).getAttribute("href")).toBe("/essays");

    const inbox = screen.getByRole("region", { name: "Inbox · 4 waiting" });
    expect(within(inbox).getByRole("link", { name: /Heard on the train/ }).getAttribute("href")).toBe("/notes/n9");
    expect(within(inbox).getByRole("link", { name: "Open inbox" }).getAttribute("href")).toBe("/inbox");

    const recent = screen.getByRole("region", { name: "Recently touched notes" });
    expect(within(recent).getByRole("link", { name: /Paper beats screens/ }).textContent).toContain("Idea");
  });

  it("asks for a first piece when there is none, and says when nothing is waiting", () => {
    render(<HomeView pieces={[]} inbox={{ count: 0, notes: [] }} recent={[]} />);

    const next = screen.getByRole("region", { name: "Continue" });
    expect(next.textContent).toContain("No essays yet");
    expect(within(next).getByRole("link", { name: "Start a piece" }).getAttribute("href")).toBe("/pieces/new");
    expect(screen.queryByRole("region", { name: "Essays in progress" })).toBeNull();
    expect(screen.getByRole("region", { name: "Inbox" }).textContent).toContain("Nothing waiting");
    expect(screen.queryByRole("region", { name: "Recently touched notes" })).toBeNull();
  });
});

describe("FirstSteps", () => {
  it("leads a new writer to a first note, a first piece, or their vault", () => {
    render(<FirstSteps />);

    expect(screen.getByRole("heading", { name: "Start with a thought" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "New note" }).getAttribute("href")).toBe("/inbox?new");
    expect(screen.getByRole("link", { name: "Start a piece" }).getAttribute("href")).toBe("/pieces/new");
    expect(screen.getByRole("link", { name: /Import/ }).getAttribute("href")).toBe("/import");
  });
});
