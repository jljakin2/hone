import type { Locator, Page } from "@playwright/test";

import { createAccount, deleteAccount, expect, test } from "./support/accounts";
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

function stones(page: Page) {
  return page.getByRole("region", { name: "Stepping stones" });
}

async function link(page: Page, query: string, title: string) {
  await field(page).fill(query);
  await page.getByRole("option", { name: title, exact: true }).click();
  await expect(linkedNotes(page).getByRole("link", { name: title, exact: true })).toBeVisible();
}

test("a writer links two notes and removes the link from either note", async ({ page, signedIn }) => {
  const [writing, drafts] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea" },
    { title: "Drafts stall without a claim", kind: "question" },
  ]);

  await page.goto(`/notes/${writing}`);
  await link(page, "drafts", "Drafts stall without a claim");
  await expect.poll(() => linksOf(writing)).toEqual([drafts]);

  // The link shows from the other note too, and comes off from there.
  await linkedNotes(page).getByRole("link", { name: "Drafts stall without a claim" }).click();
  await expect(page).toHaveURL(`/notes/${drafts}`);
  await expect(linkedNotes(page).getByRole("link", { name: "Writing is thinking" })).toBeVisible();
  await tieItBack(page).getByRole("button", { name: "Unlink Writing is thinking" }).click();
  await expect(linkedNotes(page)).toHaveCount(0);
  await expect.poll(() => linksOf(writing)).toEqual([]);

  // Linked from the second note, removed from the first.
  await link(page, "writing", "Writing is thinking");
  await expect.poll(() => linksOf(drafts)).toEqual([writing]);
  await page.goto(`/notes/${writing}`);
  await tieItBack(page).getByRole("button", { name: "Unlink Drafts stall without a claim" }).click();
  await expect.poll(() => linksOf(writing)).toEqual([]);
  await page.reload();
  await expect(linkedNotes(page)).toHaveCount(0);
});

test("Escape, Backspace and leaving the field never unlink a note", async ({ page, signedIn }) => {
  const [writing, drafts, paper] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea" },
    { title: "Drafts stall without a claim", kind: "question" },
    { title: "Paper beats screens", kind: "story" },
  ]);

  await page.goto(`/notes/${writing}`);
  await link(page, "drafts", "Drafts stall without a claim");
  await link(page, "paper", "Paper beats screens");
  await expect.poll(() => linksOf(writing)).toEqual([drafts, paper].sort());

  const input = field(page);
  await input.press("Escape");
  await input.press("Escape");
  await input.press("Backspace");
  await input.press("Backspace");
  await input.fill("dr");
  await input.press("Escape");
  await input.press("Backspace");
  await input.press("Backspace");
  await input.press("Tab");
  await page.getByRole("heading", { name: "Tie it back" }).click();

  await expect(linkedNotes(page).getByRole("link")).toHaveCount(2);
  await expect.poll(() => linksOf(writing)).toEqual([drafts, paper].sort());
  await page.reload();
  await expect(linkedNotes(page).getByRole("link")).toHaveCount(2);
});

test("Tie it back searches only the writer's notes and lists the linked notes", async ({ page, signedIn }) => {
  const other = await createAccount();
  try {
    await seedNotes(other.id, [{ title: "Paper planted elsewhere", kind: "idea" }]);
    const [writing] = await seedNotes(signedIn.id, [
      { title: "Writing is thinking", kind: "idea" },
      { title: "Paper beats screens", kind: "story" },
      { title: "Paper cuts", kind: "story" },
    ]);

    await page.goto(`/notes/${writing}`);
    await expect(tieItBack(page).getByRole("heading", { name: "Tie it back" })).toBeVisible();
    await expect(linkedNotes(page)).toHaveCount(0);

    await field(page).fill("paper");
    await expect(page.getByRole("option", { name: "Paper beats screens" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Paper cuts" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Paper planted elsewhere" })).toHaveCount(0);
    await page.getByRole("option", { name: "Paper beats screens" }).click();
    await expect(linkedNotes(page).getByRole("link", { name: "Paper beats screens" })).toBeVisible();

    // A note already linked, and the note itself, are not offered.
    await field(page).fill("paper");
    await expect(page.getByRole("option", { name: "Paper cuts" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Paper beats screens" })).toHaveCount(0);
    await field(page).fill("writing is");
    await expect(page.getByText("No other notes match.")).toBeVisible();
    await expect(page.getByRole("option")).toHaveCount(0);
  } finally {
    await deleteAccount(other.id);
  }
});

test("stepping stones show linked notes and their links one step further", async ({ page, signedIn }) => {
  const [writing, drafts, paper, claim] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea" },
    { title: "Drafts stall without a claim", kind: "question" },
    { title: "Paper beats screens", kind: "story" },
    { title: "A claim is a bet", kind: "idea" },
  ]);
  await seedLinks(signedIn.id, [
    [writing, drafts],
    [writing, paper],
    [drafts, claim],
  ]);

  await page.goto(`/notes/${writing}`);
  const region = stones(page);
  await expect(region.getByText("Writing is thinking", { exact: true })).toBeVisible();

  const near = region.getByRole("list", { name: "Linked to this note" });
  await expect(near.locator(":scope > li > a")).toHaveText(["Drafts stall without a claim", "Paper beats screens"], {
    useInnerText: true,
  });
  // It sits beyond the near stone that reaches it, on the same side of this note.
  const far = region.getByRole("list", { name: "One step further out" });
  await expect(far.getByRole("link")).toHaveCount(1);
  const farStone = far.getByRole("link", { name: "A claim is a bet" });
  await expect(farStone).toBeVisible();
  // The far stones carry their titles too.
  await expect(far.getByText("A claim is a bet")).toBeVisible();
  const centreBox = await boxOf(region.getByText("This note:").locator(".."));
  const nearBox = await boxOf(near.getByRole("link", { name: "Drafts stall without a claim" }));
  const farBox = await boxOf(farStone);
  const side = (box: Box) => Math.sign(box.x + box.width / 2 - (centreBox.x + centreBox.width / 2));
  expect(side(farBox)).toBe(side(nearBox));
  expect(farBox.y).toBeGreaterThan(nearBox.y);
});

test("clicking a stone opens that note", async ({ page, signedIn }) => {
  const [writing, drafts, paper, claim] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea" },
    { title: "Drafts stall without a claim", kind: "question" },
    { title: "Paper beats screens", kind: "story" },
    { title: "A claim is a bet", kind: "idea" },
  ]);
  await seedLinks(signedIn.id, [
    [writing, drafts],
    [writing, paper],
    [drafts, claim],
  ]);

  await page.goto(`/notes/${writing}`);
  await stones(page).getByRole("link", { name: "Drafts stall without a claim" }).click();
  await expect(page).toHaveURL(`/notes/${drafts}`);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Drafts stall without a claim");

  // From the keyboard, a far stone opens too.
  const far = stones(page).getByRole("list", { name: "One step further" }).getByRole("link", {
    name: "Paper beats screens",
  });
  await far.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/notes/${paper}`);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Paper beats screens");
});

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// Every match in one trip to the page, so the boxes all come from one moment.
// A bounding box measured one element at a time reads as missing when the page
// re-renders between finding the element and measuring it, as it can just
// after it loads.
async function boxesOf(locator: Locator): Promise<Box[]> {
  const boxes = await locator.evaluateAll((elements) =>
    elements.map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );
  // As a bounding box would, anything that does not show fails here.
  for (const box of boxes) expect(box.width * box.height, "it shows").toBeGreaterThan(0);
  return boxes;
}

async function boxOf(locator: Locator): Promise<Box> {
  const boxes = await boxesOf(locator);
  expect(boxes, "exactly one").toHaveLength(1);
  return boxes[0];
}

function expectNoOverlap(boxes: Box[]) {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      expect(overlaps(boxes[i], boxes[j]), `stones ${i} and ${j} overlap`).toBe(false);
    }
  }
}

test("at most 6 near and 12 far stones show, the rest are counted, and none overlap", async ({
  page,
  signedIn,
}) => {
  // Zero-padded, so the titles sort in the order they are made.
  const near = Array.from({ length: 8 }, (_, i) => ({
    title: `Near note 0${i + 1} with a title long enough to cut`,
    kind: "idea",
  }));
  const far = Array.from({ length: 16 }, (_, i) => ({ title: `Far note ${i + 1}`, kind: "idea" }));
  const [centre, ...rest] = await seedNotes(signedIn.id, [
    { title: "The centre, with a title long enough to cut", kind: "idea" },
    ...near,
    ...far,
  ]);
  const nearIds = rest.slice(0, 8);
  const farIds = rest.slice(8);
  await seedLinks(signedIn.id, [
    ...nearIds.map((id): [string, string] => [centre, id]),
    // Every far note hangs off one of the six near notes on the page.
    ...farIds.map((id, i): [string, string] => [nearIds[i % 6], id]),
  ]);

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/notes/${centre}`);
    // The map settles once its stones are measured; boxes are read after that.
    await page.waitForLoadState("networkidle");
    const region = stones(page);
    const nearStones = region.getByRole("list", { name: "Linked to this note" }).locator(":scope > li > a");
    const farStones = region.getByRole("list", { name: "One step further" }).getByRole("link");
    await expect(nearStones).toHaveCount(6);
    await expect(farStones).toHaveCount(12);
    await expect(region.getByText("+2 more linked notes")).toBeVisible();
    await expect(region.getByText("+4 more one step further")).toBeVisible();

    const centreBox = await boxOf(region.getByText("This note:").locator(".."));
    const nearBoxes = await boxesOf(nearStones);
    const farBoxes = await boxesOf(farStones);
    expectNoOverlap([centreBox, ...nearBoxes, ...farBoxes]);

    // Every stone sits inside the map, which pans where the screen is narrower,
    // and each near stone shows enough of its title to read.
    const box = await boxOf(region.getByRole("group", { name: "Map of nearby notes" }));
    for (const b of [...nearBoxes, ...farBoxes]) {
      expect(b.x).toBeGreaterThanOrEqual(box.x);
      expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width);
      expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height);
    }
    const canvas = region.locator("[data-stone-canvas]");
    const pans = await canvas.evaluate((element) => element.scrollWidth > element.clientWidth);
    expect(pans).toBe(box.width > viewport.width);
    for (const b of nearBoxes) {
      expect(b.width).toBeGreaterThanOrEqual(70);
    }
  }

  // On a phone, the stones come after Tie it back.
  const tie = await boxOf(tieItBack(page));
  const map = await boxOf(stones(page));
  expect(map.y).toBeGreaterThan(tie.y + tie.height - 1);
});

test("a note with no links says how to start the stones", async ({ page, signedIn }) => {
  const [lonely] = await seedNotes(signedIn.id, [{ title: "On its own", kind: "idea" }]);
  await page.goto(`/notes/${lonely}`);
  await expect(stones(page).getByText("No stepping stones yet.")).toBeVisible();
  await expect(stones(page).getByRole("link")).toHaveCount(0);
});
