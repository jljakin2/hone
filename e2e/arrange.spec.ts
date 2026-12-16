import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./support/accounts";
import { seedNotes } from "./support/notes";
import { boardOf, seedBoard, seedPiece } from "./support/pieces";

function tray(page: Page) {
  return page.getByRole("region", { name: "Tray" });
}

function board(page: Page) {
  return page.getByRole("region", { name: "Board" });
}

function order(page: Page) {
  return page.getByRole("region", { name: "Order" });
}

function card(page: Page, name: string) {
  return board(page).getByRole("group", { name });
}

function orderList(page: Page) {
  return order(page).getByRole("list", { name: "Order from your arrows" });
}

/** Drags with the mouse, in small steps, as a writer would. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

async function centre(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("not on screen");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("ideas and gathered notes wait in the tray, go on the board and can be dragged anywhere", async ({ page, signedIn }) => {
  const [paper] = await seedNotes(signedIn.id, [{ title: "Paper beats screens", kind: "story" }]);
  const pieceId = await seedPiece(signedIn.id, {
    claim: "Think on paper first",
    ideas: ["Writing is thinking", "Drafts stall without a claim"],
    notes: [paper],
  });

  await page.goto(`/pieces/${pieceId}/arrange`);
  await expect(page.getByRole("navigation", { name: "Steps" }).getByRole("link", { name: "Arrange" })).toHaveAttribute(
    "aria-current",
    "step",
  );
  // The claim stays pinned above the board.
  await expect(page.getByRole("textbox", { name: "Claim" })).toHaveValue("Think on paper first");

  // Nothing is on the board yet: every idea and gathered note waits in the tray.
  await expect(tray(page).getByRole("listitem")).toHaveText([
    /Writing is thinking/,
    /Drafts stall without a claim/,
    /Paper beats screens/,
  ]);
  await expect(board(page).getByRole("group")).toHaveCount(0);

  // Placed with a button...
  await tray(page).getByRole("button", { name: "Place Writing is thinking on the board" }).click();
  await expect(card(page, "Idea: Writing is thinking")).toBeVisible();
  await expect(tray(page).getByRole("listitem")).toHaveCount(2);

  // ...or dragged out of the tray onto the board.
  await tray(page).getByRole("listitem").filter({ hasText: "Paper beats screens" }).dragTo(board(page), {
    targetPosition: { x: 120, y: 320 },
  });
  await expect(card(page, "Note, story: Paper beats screens")).toBeVisible();
  await expect(tray(page).getByRole("listitem")).toHaveText([/Drafts stall without a claim/]);
  await expect.poll(async () => Object.keys((await boardOf(pieceId)).cards).sort()).toEqual([
    "Paper beats screens",
    "Writing is thinking",
  ]);

  // A card is dragged anywhere on the board, and the spot is stored.
  const before = (await boardOf(pieceId)).cards["Writing is thinking"];
  const idea = card(page, "Idea: Writing is thinking");
  const start = await centre(idea);
  await drag(page, start, { x: start.x + 260, y: start.y + 140 });
  await expect.poll(async () => (await boardOf(pieceId)).cards["Writing is thinking"].x).toBeGreaterThan(before.x + 50);
  const after = (await boardOf(pieceId)).cards["Writing is thinking"];
  expect(after.y).toBeGreaterThan(before.y + 25);

  // A card also moves without a mouse: picked up, stepped with the arrow keys, put down.
  await idea.focus();
  await page.keyboard.press("Enter");
  for (let step = 0; step < 4; step++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await boardOf(pieceId)).cards["Writing is thinking"].y).toBeGreaterThan(after.y + 10);
  const moved = (await boardOf(pieceId)).cards["Writing is thinking"];

  // After a reload the board and the tray are as the writer left them.
  await page.reload();
  await expect(card(page, "Idea: Writing is thinking")).toBeVisible();
  await expect(tray(page).getByRole("listitem")).toHaveText([/Drafts stall without a claim/]);
  expect((await boardOf(pieceId)).cards["Writing is thinking"]).toEqual(moved);

  // A card goes back to the tray.
  await card(page, "Note, story: Paper beats screens")
    .getByRole("button", { name: "Put Paper beats screens back in the tray" })
    .click();
  await expect(tray(page).getByRole("listitem")).toHaveText([/Drafts stall without a claim/, /Paper beats screens/]);
  await expect.poll(async () => Object.keys((await boardOf(pieceId)).cards)).toEqual(["Writing is thinking"]);
});

test("an idea and a note look different without relying on colour", async ({ page, signedIn }) => {
  const [paper] = await seedNotes(signedIn.id, [{ title: "Paper beats screens", kind: "story" }]);
  const pieceId = await seedPiece(signedIn.id, { ideas: ["Writing is thinking"], notes: [paper] });
  await seedBoard(pieceId, [
    { idea: "Writing is thinking", x: 0, y: 0 },
    { note: paper, x: 320, y: 0 },
  ]);

  await page.goto(`/pieces/${pieceId}/arrange`);
  // Each card says in words what it is, and the two are drawn in different shapes.
  const idea = card(page, "Idea: Writing is thinking");
  const note = card(page, "Note, story: Paper beats screens");
  await expect(idea).toContainText("Idea");
  await expect(note).toContainText("Note · Story");
  await expect(idea.locator("[data-card]")).toHaveAttribute("data-card", "idea");
  await expect(note.locator("[data-card]")).toHaveAttribute("data-card", "note");
  const styles = async (locator: Locator) =>
    locator.locator("[data-card]").evaluate((el) => {
      const style = getComputedStyle(el);
      return { left: style.borderLeftWidth, style: style.borderTopStyle };
    });
  expect(await styles(idea)).not.toEqual(await styles(note));
  // A note opens from its card.
  await expect(note.getByRole("link", { name: "Open Paper beats screens" })).toHaveAttribute(
    "href",
    new RegExp(`/notes/${paper}\\?piece=${pieceId}&step=arrange`),
  );
});

test("the writer draws arrows, the order is read from them, and an arrow can be removed", async ({ page, signedIn }) => {
  const pieceId = await seedPiece(signedIn.id, {
    claim: "Think on paper first",
    ideas: ["Open with the stall", "Name the claim", "Show the draft", "A loose thought"],
  });
  const [stall, claim] = await seedBoard(pieceId, [
    { idea: "Open with the stall", x: 0, y: 0 },
    { idea: "Name the claim", x: 0, y: 220 },
    { idea: "Show the draft", x: 360, y: 220 },
    { idea: "A loose thought", x: 360, y: 0 },
  ]);

  await page.goto(`/pieces/${pieceId}/arrange`);
  await expect(order(page).getByText("Draw an arrow from one card to another to set the order.")).toBeVisible();

  // An arrow drawn with the mouse, from one card's edge to the next card.
  const handle = (id: string, kind: "source" | "target") =>
    board(page).locator(`.react-flow__node[data-id="${id}"] .react-flow__handle.${kind}`);
  await drag(page, await centre(handle(stall, "source")), await centre(handle(claim, "target")));
  await expect(orderList(page).getByRole("listitem")).toHaveText([/^1\s*Open with the stall/, /^2\s*Name the claim/]);

  // An arrow drawn without the mouse.
  await order(page).getByRole("combobox", { name: "Arrow from" }).click();
  await page.getByRole("option", { name: "Name the claim" }).click();
  await order(page).getByRole("combobox", { name: "Arrow to" }).click();
  await page.getByRole("option", { name: "Show the draft" }).click();
  await order(page).getByRole("button", { name: "Draw arrow" }).click();

  await expect(orderList(page).getByRole("listitem")).toHaveText([
    /^1\s*Open with the stall/,
    /^2\s*Name the claim/,
    /^3\s*Show the draft/,
  ]);
  // A card with no arrows is not part of the order, and says so.
  await expect(order(page).getByRole("list", { name: "On the board, no arrows yet" })).toHaveText(/A loose thought/);
  await expect.poll(async () => (await boardOf(pieceId)).arrows).toEqual([
    "Name the claim → Show the draft",
    "Open with the stall → Name the claim",
  ]);

  // A second arrow out of one card is a branch. Each card sits under the card its arrow comes
  // from, so the strand on from "Name the claim" stays together; the branch is said to be unordered.
  await order(page).getByRole("combobox", { name: "Arrow from" }).click();
  await page.getByRole("option", { name: "Open with the stall" }).click();
  await order(page).getByRole("combobox", { name: "Arrow to" }).click();
  await page.getByRole("option", { name: "A loose thought" }).click();
  await order(page).getByRole("button", { name: "Draw arrow" }).click();
  const items = orderList(page).getByRole("listitem");
  await expect(items).toHaveText([
    /^1\s*Open with the stall/,
    /^1\.1\s*A loose thought/,
    /^1\.2\s*Name the claim/,
    /^1\.2\.1\s*Show the draft/,
  ]);
  const indent = async (index: number) => (await items.nth(index).locator("span").first().boundingBox())?.x ?? 0;
  const [top, branch, strand] = [await indent(0), await indent(2), await indent(3)];
  expect(branch).toBeGreaterThan(top);
  expect(strand).toBeGreaterThan(branch);
  await expect(
    order(page).getByText(
      "“Open with the stall” points to 2 cards: “A loose thought”, “Name the claim”. No arrow sets their order, so they are listed by where they sit, top to bottom.",
    ),
  ).toBeVisible();

  // Removed from the list...
  await order(page).getByRole("button", { name: "Remove arrow from Open with the stall to A loose thought" }).click();
  await expect(order(page).getByText(/points to 2 cards/)).toHaveCount(0);
  // ...or from the board, with the keyboard.
  const arrow = board(page).getByRole("button", { name: "Arrow from Name the claim to Show the draft" });
  await arrow.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Delete");
  await expect(orderList(page).getByRole("listitem")).toHaveText([/^1\s*Open with the stall/, /^2\s*Name the claim/]);
  await expect.poll(async () => (await boardOf(pieceId)).arrows).toEqual(["Open with the stall → Name the claim"]);

  // The order is read again after a reload, from the stored arrows.
  await page.reload();
  await expect(orderList(page).getByRole("listitem")).toHaveText([/^1\s*Open with the stall/, /^2\s*Name the claim/]);
});

test("arrows that go round in a circle are named, not numbered", async ({ page, signedIn }) => {
  const pieceId = await seedPiece(signedIn.id, { ideas: ["First", "Second"] });
  await seedBoard(
    pieceId,
    [
      { idea: "First", x: 0, y: 0 },
      { idea: "Second", x: 0, y: 220 },
    ],
    [
      [0, 1],
      [1, 0],
    ],
  );

  await page.goto(`/pieces/${pieceId}/arrange`);
  await expect(orderList(page)).toHaveCount(0);
  await expect(order(page).getByText("These arrows go round in a circle: First → Second → First.")).toBeVisible();
});

test("a card placed or moved while offline stays where the writer put it, says it is retrying, and is saved once the network is back", async ({
  page,
  context,
  signedIn,
}) => {
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first", ideas: ["Open with the stall", "Name the claim"] });
  await seedBoard(pieceId, [{ idea: "Open with the stall", x: 0, y: 0 }]);
  await page.goto(`/pieces/${pieceId}/arrange`);
  const stall = card(page, "Idea: Open with the stall");
  await expect(stall).toBeVisible();

  await context.setOffline(true);
  await tray(page).getByRole("button", { name: "Place Name the claim on the board" }).click();
  await stall.focus();
  await page.keyboard.press("Enter");
  for (let step = 0; step < 4; step++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  const moved = await stall.boundingBox();
  await expect(page.getByRole("status").filter({ hasText: "Not saved yet. Retrying." })).toBeVisible();
  await expect(card(page, "Idea: Name the claim")).toBeVisible();
  await expect(tray(page).getByRole("listitem")).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: /Try again/ })).toHaveCount(0);

  await context.setOffline(false);
  await expect
    .poll(async () => (await boardOf(pieceId)).cards, { timeout: 15_000 })
    .toEqual({
      "Open with the stall": { x: 0, y: expect.any(Number) },
      "Name the claim": expect.anything(),
    });
  expect((await boardOf(pieceId)).cards["Open with the stall"].y).toBeGreaterThan(10);
  await expect(page.getByRole("status").filter({ hasText: "Not saved yet. Retrying." })).toHaveCount(0);
  expect(await stall.boundingBox()).toEqual(moved);
  await expect(card(page, "Idea: Name the claim")).toBeVisible();
});
