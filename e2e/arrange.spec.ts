import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./support/accounts";
import { seedNotes } from "./support/notes";
import { boardOf, seedPiece } from "./support/pieces";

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

test("A13 ideas and gathered notes go from the tray onto the board, are dragged anywhere, joined by arrows that set the order, and come back", async ({ page, signedIn }) => {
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

  // Arrows set the order: one drawn with the mouse from one card's edge to the next...
  await tray(page).getByRole("button", { name: "Place Drafts stall without a claim on the board" }).click();
  await expect(card(page, "Idea: Drafts stall without a claim")).toBeVisible();
  await expect(order(page).getByText("Draw an arrow from one card to another to set the order.")).toBeVisible();
  // The card shows before it is saved, so the board is read once it has landed.
  await expect.poll(async () => Object.keys((await boardOf(pieceId)).ids)).toContain("Drafts stall without a claim");
  const { ids } = await boardOf(pieceId);
  const handle = (id: string, kind: "source" | "target") =>
    board(page).locator(`.react-flow__node[data-id="${id}"] .react-flow__handle.${kind}`);
  await drag(page, await centre(handle(ids["Writing is thinking"], "source")), await centre(handle(ids["Drafts stall without a claim"], "target")));
  await expect(orderList(page).getByRole("listitem")).toHaveText([/^1\s*Writing is thinking/, /^2\s*Drafts stall without a claim/]);

  // ...and one without it.
  await order(page).getByRole("combobox", { name: "Arrow from" }).click();
  await page.getByRole("option", { name: "Drafts stall without a claim" }).click();
  await order(page).getByRole("combobox", { name: "Arrow to" }).click();
  await page.getByRole("option", { name: "Paper beats screens" }).click();
  await order(page).getByRole("button", { name: "Draw arrow" }).click();
  await expect(orderList(page).getByRole("listitem")).toHaveText([
    /^1\s*Writing is thinking/,
    /^2\s*Drafts stall without a claim/,
    /^3\s*Paper beats screens/,
  ]);
  await expect.poll(async () => (await boardOf(pieceId)).arrows).toEqual([
    "Drafts stall without a claim → Paper beats screens",
    "Writing is thinking → Drafts stall without a claim",
  ]);

  // An arrow comes off the board with the keyboard, and the order is read again after a reload.
  const arrow = board(page).getByRole("button", { name: "Arrow from Drafts stall without a claim to Paper beats screens" });
  await arrow.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Delete");
  await expect.poll(async () => (await boardOf(pieceId)).arrows).toEqual(["Writing is thinking → Drafts stall without a claim"]);
  await page.reload();
  await expect(orderList(page).getByRole("listitem")).toHaveText([/^1\s*Writing is thinking/, /^2\s*Drafts stall without a claim/]);

  // A card goes back to the tray.
  await card(page, "Note, story: Paper beats screens")
    .getByRole("button", { name: "Put Paper beats screens back in the tray" })
    .click();
  await expect(tray(page).getByRole("listitem")).toHaveText([/Paper beats screens/]);
  await expect.poll(async () => Object.keys((await boardOf(pieceId)).cards).sort()).toEqual([
    "Drafts stall without a claim",
    "Writing is thinking",
  ]);
});
