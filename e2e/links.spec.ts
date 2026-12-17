import type { Page } from "@playwright/test";

import { expect, test } from "./support/accounts";
import { linksOf, seedLinks, seedNotes } from "./support/notes";

function tieItBack(page: Page) {
  return page.getByRole("region", { name: "Tie it back" });
}

function field(page: Page) {
  return page.getByRole("combobox", { name: "What does this remind you of?" });
}

function linkedNotes(page: Page) {
  return tieItBack(page).getByRole("list", { name: "Linked notes" });
}

async function link(page: Page, query: string, title: string) {
  await field(page).fill(query);
  await page.getByRole("option", { name: title, exact: true }).click();
  await expect(linkedNotes(page).getByRole("link", { name: title, exact: true })).toBeVisible();
}

test("A8 a writer links two notes, sees the stepping stones two steps out, and removes the link from either note", async ({
  page,
  signedIn,
}) => {
  const [writing, drafts, claim] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea" },
    { title: "Drafts stall without a claim", kind: "question" },
    { title: "A claim is a bet", kind: "idea" },
  ]);
  await seedLinks(signedIn.id, [[drafts, claim]]);

  await page.goto(`/notes/${writing}`);
  await link(page, "drafts", "Drafts stall without a claim");
  await expect.poll(() => linksOf(writing)).toEqual([drafts]);

  // The stones: the linked note one step out, and its own link one further, read from real links.
  await page.reload();
  const stones = page.getByRole("region", { name: "Stepping stones" });
  const near = stones.getByRole("list", { name: "Linked to this note" });
  await expect(near.getByRole("link")).toHaveText(["Drafts stall without a claim"], { useInnerText: true });
  const far = stones.getByRole("list", { name: "One step further" });
  await expect(far.getByRole("link")).toHaveCount(1);
  await expect(far.getByRole("link", { name: "A claim is a bet" })).toBeVisible();

  // The link shows from the other note too, and comes off from there.
  await linkedNotes(page).getByRole("link", { name: "Drafts stall without a claim" }).click();
  await expect(page).toHaveURL(`/notes/${drafts}`);
  await expect(linkedNotes(page).getByRole("link", { name: "Writing is thinking" })).toBeVisible();
  await tieItBack(page).getByRole("button", { name: "Unlink Writing is thinking" }).click();
  await expect(linkedNotes(page).getByRole("link", { name: "Writing is thinking" })).toHaveCount(0);
  await expect.poll(() => linksOf(writing)).toEqual([]);

  // Linked from the second note, removed from the first.
  await link(page, "writing", "Writing is thinking");
  await expect.poll(() => linksOf(drafts)).toEqual([claim, writing].sort());
  await page.goto(`/notes/${writing}`);
  await tieItBack(page).getByRole("button", { name: "Unlink Drafts stall without a claim" }).click();
  await expect.poll(() => linksOf(writing)).toEqual([]);
  await page.reload();
  await expect(linkedNotes(page)).toHaveCount(0);
});
