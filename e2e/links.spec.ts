import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./support/accounts";
import { pieceOf } from "./support/pieces";
import { linksOf, seedLinks, seedNotes } from "./support/notes";

function tieItBack(page: Page) {
  return page.getByRole("region", { name: "Tie it back" });
}

function field(page: Page) {
  return page.getByRole("combobox", { name: "Link a note" });
}

function linkedNotes(page: Page) {
  return tieItBack(page).getByRole("list", { name: "Linked notes" });
}

async function link(page: Page, query: string, title: string) {
  await field(page).fill(query);
  await page.getByRole("option", { name: title, exact: true }).click();
  await expect(linkedNotes(page).getByRole("link", { name: title, exact: true })).toBeVisible();
}

// Titles as writers write them: 45 to 60 characters.
const longTitles = [
  "Editing is thinking twice about the same sentence",
  "Notes that link themselves are notes nobody reads",
  "A draft stalls when the claim is still only a feeling",
  "Writing by hand slows the thinking down enough to choose",
  "The second thought lands in the margin, never in the draft",
  "Short notes are easier to link than long essays",
  "Every outline is a guess about where the argument goes",
  "Reading notes aloud shows which ones still make sense",
  "Most ideas arrive while walking, not while sitting down",
  "A note that cannot be found again was never really kept",
  "Rewriting the opening last saves the whole piece",
  "The claim should fit on one line before the draft starts",
  "Tags help only when they name a question, not a topic",
  // A title with no spaces, which the browser cannot break at a word.
  "https://example.com/essays/writing-is-thinking-twice",
];

/** Every stone label in the map that is cut: wrapped past three lines, or clipped. */
async function cutLabels(stones: Locator) {
  return stones.locator("[data-stone-label]").evaluateAll((labels) =>
    labels
      .filter((label) => {
        const element = label as HTMLElement;
        const lines = Math.round(element.clientHeight / parseFloat(getComputedStyle(element).lineHeight));
        return element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth || lines > 3;
      })
      .map((label) => label.textContent),
  );
}

/** Pairs of stones in the map whose boxes meet, by title. */
async function overlappingStones(stones: Locator) {
  return stones.locator('[data-slot="stone"]').evaluateAll((all) => {
    const boxes = all.map((stone) => ({ title: stone.textContent, box: stone.getBoundingClientRect() }));
    const meet = (a: DOMRect, b: DOMRect) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    return boxes.flatMap((a, i) =>
      boxes.slice(i + 1).filter((b) => meet(a.box, b.box)).map((b) => `${a.title} / ${b.title}`),
    );
  });
}

test("A8 a writer links notes, finds captures by their first line and titles literally, walks and picks the stepping stones, removes a link from either note, and a long graph keeps every title whole", async ({
  page,
  signedIn,
}) => {
  test.setTimeout(90_000);
  const [writing, drafts, claim, , percent] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea" },
    { title: "Drafts stall without a claim", kind: "question" },
    { title: "A claim is a bet", kind: "idea" },
    { title: "", inInbox: true, body: "Rivers carve their own beds\nand then lie in them." },
    { title: "100% of drafts_v2", kind: "idea" },
    { title: "1000 of drafts v2", kind: "idea" },
  ]);
  await seedLinks(signedIn.id, [[drafts, claim]]);

  await page.goto(`/notes/${writing}`);
  await page.waitForLoadState("networkidle");
  await expect(field(page)).toHaveAttribute("placeholder", "Link a note…");
  const stones = page.getByRole("region", { name: "Stepping stones" });
  const near = stones.getByRole("list", { name: "Linked to this note" }).locator(":scope > li > a");
  const far = stones.getByRole("list", { name: "One step further" }).getByRole("link");

  // A link shows in the graph at once, with the linked note's own link one step further, read from real links.
  await link(page, "drafts stall", "Drafts stall without a claim");
  await expect(near).toHaveText(["Drafts stall without a claim"], { useInnerText: true });
  await expect(far).toHaveText(["A claim is a bet"], { useInnerText: true });
  await expect.poll(() => linksOf(writing)).toEqual([drafts]);

  // An untitled capture is found by its first line, not by words further down.
  await field(page).fill("lie in them");
  await expect(page.getByRole("option")).toHaveCount(0);
  await field(page).fill("rivers carve");
  await expect(page.getByRole("option")).toHaveText(["Rivers carve their own beds"]);
  // % and _ are searched as written: as wildcards they would match "1000 of drafts v2" too.
  await field(page).fill("100% of drafts_");
  await expect(page.getByRole("option")).toHaveText(["100% of drafts_v2"]);
  await page.getByRole("option", { name: "100% of drafts_v2" }).click();
  await expect(near).toHaveText(["100% of drafts_v2", "Drafts stall without a claim"], { useInnerText: true });
  await expect.poll(() => linksOf(writing)).toEqual([drafts, percent].sort());

  // A stone opens its note by click, and a far one by Tab then Enter.
  await near.filter({ hasText: "Drafts stall without a claim" }).click();
  await expect(page).toHaveURL(`/notes/${drafts}`);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Drafts stall without a claim");
  await page.goto(`/notes/${writing}`);
  await stones.getByRole("link", { name: "Drafts stall without a claim" }).focus();
  await page.keyboard.press("Tab");
  await expect(far.filter({ hasText: "A claim is a bet" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/notes/${claim}`);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("A claim is a bet");

  // The link shows from the other note too, and comes off from there.
  await page.goto(`/notes/${drafts}`);
  await expect(linkedNotes(page).getByRole("link", { name: "Writing is thinking" })).toBeVisible();
  await tieItBack(page).getByRole("button", { name: "Unlink Writing is thinking" }).click();
  await expect(linkedNotes(page).getByRole("link", { name: "Writing is thinking" })).toHaveCount(0);
  await expect.poll(() => linksOf(writing)).toEqual([percent]);

  // Linked from the second note, removed from the first.
  await link(page, "writing", "Writing is thinking");
  await expect.poll(() => linksOf(drafts)).toEqual([claim, writing].sort());
  await page.goto(`/notes/${writing}`);
  await tieItBack(page).getByRole("button", { name: "Unlink Drafts stall without a claim" }).click();
  await expect.poll(() => linksOf(writing)).toEqual([percent]);
  await page.reload();
  await expect(linkedNotes(page).getByRole("link")).toHaveText(["100% of drafts_v2"]);

  // Two stones picked start a piece with both gathered.
  await stones.getByRole("button", { name: "Pick two to start a piece" }).click();
  await stones.getByRole("button", { name: "This note: Writing is thinking" }).click();
  await stones.getByRole("button", { name: "100% of drafts_v2" }).click();
  await stones.getByRole("button", { name: "Start a piece from these" }).click();
  await expect(page).toHaveURL(/\/pieces\/[0-9a-f-]{36}$/);
  const pieceId = page.url().split("/").pop()!;
  expect((await pieceOf(pieceId)).notes).toEqual([writing, percent].sort());

  // Five near stones and nine far ones, every title 45 to 60 characters and one with no spaces: each whole, none overlapping.
  const [centre, ...rest] = await seedNotes(signedIn.id, [
    { title: "Think on paper, then on the screen, then on paper again", kind: "idea" },
    ...longTitles.map((title) => ({ title, kind: "idea" })),
  ]);
  const nearIds = rest.slice(0, 5);
  const farIds = rest.slice(5, 14);
  await seedLinks(signedIn.id, [
    ...nearIds.map((id): [string, string] => [centre, id]),
    ...farIds.map((id, i): [string, string] => [nearIds[i % 5], id]),
  ]);
  const map = stones.getByRole("group", { name: "Map of nearby notes" });
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/notes/${centre}`);
    // The map settles once its stones are measured.
    await page.waitForLoadState("networkidle");
    await expect(near).toHaveCount(5);
    await expect(far).toHaveCount(9);
    for (const [i, id] of [...nearIds, ...farIds].entries()) {
      await expect(map.locator(`a[href="/notes/${id}"]`), `${viewport.width}px`).toHaveText(longTitles[i]);
    }
    expect(await cutLabels(stones), `${viewport.width}px`).toEqual([]);
    expect(await overlappingStones(map), `${viewport.width}px`).toEqual([]);
  }
});
