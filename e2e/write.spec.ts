import type { Locator, Page } from "@playwright/test";

import { adminClient, expect, test } from "./support/accounts";
import { seedNotes } from "./support/notes";
import { seedBoard, seedPiece, writingOf } from "./support/pieces";

/** The block on the page for the point with this text: its heading, card and paragraph. */
function point(page: Page, text: string) {
  return page.getByRole("group", { name: new RegExp(text) });
}

function paragraph(page: Page, text: string) {
  return point(page, text).getByRole("textbox");
}

function tries(page: Page) {
  return page.getByRole("region", { name: "Tries at this sentence" });
}

/** Puts the cursor at this place in the paragraph, as a click would. */
async function cursorAt(field: Locator, offset: number) {
  await field.focus();
  await field.evaluate((element: HTMLTextAreaElement, at) => element.setSelectionRange(at + 1, at + 1), offset);
  await field.press("ArrowLeft");
}

async function saved(page: Page, text: string) {
  await expect(point(page, text).getByText("Saved", { exact: true })).toBeVisible();
}

/** A piece with three ideas and a note in a chain on the board, one idea loose and one in the tray. */
async function seedChain(accountId: string) {
  const [paper] = await seedNotes(accountId, [
    { title: "Paper beats screens", kind: "story", body: "Screens scatter attention.\n\nPaper holds it." },
  ]);
  const pieceId = await seedPiece(accountId, {
    claim: "Think on paper first",
    ideas: ["Name the claim", "Show the draft", "A loose thought", "Still in the tray"],
    notes: [paper],
  });
  const cards = await seedBoard(
    pieceId,
    [
      { idea: "Name the claim", x: 0, y: 0 },
      { idea: "Show the draft", x: 0, y: 400 },
      { note: paper, x: 300, y: 200 },
      { idea: "A loose thought", x: 600, y: 600 },
    ],
    [
      [0, 2],
      [2, 1],
    ],
  );
  return { pieceId, paper, cards };
}

test("A14 a writer types under each point in the board's order, keeps every try and every sentence taken out, and the words outlive their card", async ({
  page,
  signedIn,
}) => {
  const { pieceId, cards } = await seedChain(signedIn.id);
  await page.goto(`/pieces/${pieceId}/write`);
  // The points in the order the board's arrows set.
  await expect(page.getByRole("region", { name: "The page" }).getByRole("heading")).toHaveText([
    /1.*Name the claim/,
    /2.*Paper beats screens/,
    /3.*Show the draft/,
  ]);

  // Typed freely, and kept as sentences.
  const first = paragraph(page, "Name the claim");
  await first.click();
  await first.pressSequentially("Writing is thinking. Drafts stall without a claim.");
  await first.press("Enter");
  await first.pressSequentially("Paper first.");
  await saved(page, "Name the claim");
  const field = paragraph(page, "Show the draft");
  await field.fill("First draft. The middle sentence. Last one.");
  await saved(page, "Show the draft");
  await page.reload();
  await expect(paragraph(page, "Name the claim")).toHaveValue("Writing is thinking. Drafts stall without a claim.\nPaper first.");
  expect((await writingOf(pieceId)).find((one) => one.under === "Name the claim")?.sentences.map((one) => one.text)).toEqual([
    "Writing is thinking.",
    "Drafts stall without a claim.",
    "Paper first.",
  ]);

  // Another try at a sentence, chosen from the keyboard; the others stay in its history.
  await cursorAt(field, 20);
  await field.press("ControlOrMeta+Enter");
  const another = tries(page).getByRole("textbox", { name: "Write another try" });
  for (const attempt of ["The middle, again.", "A middle, once more."]) {
    await another.fill(attempt);
    await another.press("Enter");
  }
  const list = tries(page).getByRole("radiogroup", { name: "Which try goes in the piece" });
  await list.getByRole("radio", { name: /^Try 1/ }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(list.getByRole("radio", { name: /^Try 2/ })).toBeChecked();
  await tries(page).getByRole("button", { name: "Done" }).click();
  await expect(field).toHaveValue("First draft. The middle, again. Last one.");
  await saved(page, "Show the draft");
  await page.reload();
  await expect(field).toHaveValue("First draft. The middle, again. Last one.");
  const history = ["The middle sentence.", "The middle, again.", "A middle, once more."];
  expect((await writingOf(pieceId)).find((one) => one.under === "Show the draft")!.sentences[1]).toEqual({
    text: "The middle, again.",
    tries: history,
  });

  // A sentence deleted from the text waits under Taken out, through a reload, and comes back with its tries.
  await field.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(13, 32));
  await field.press("Backspace");
  await expect(field).toHaveValue("First draft. Last one.");
  await expect(point(page, "Show the draft").getByText("Taken out (1)")).toBeVisible();
  await saved(page, "Show the draft");
  await page.reload();
  await point(page, "Show the draft").getByText("Taken out (1)").click();
  const taken = point(page, "Show the draft").getByRole("list", { name: "Taken out" });
  await expect(taken).toContainText("The middle, again.");
  await expect(taken).toContainText("3 tries");
  await taken.getByRole("button", { name: "Put back" }).click();
  await expect(field).toHaveValue("First draft. Last one. The middle, again.");
  await saved(page, "Show the draft");
  const stored = (await writingOf(pieceId)).find((one) => one.under === "Show the draft")!;
  expect(stored.sentences.map((one) => one.tries)).toEqual([["First draft."], ["Last one."], history]);
  expect(stored.taken).toEqual([]);

  // The claim's card goes back to the tray: its words go with it, out of the order.
  const admin = adminClient();
  await admin.from("board_cards").delete().eq("id", cards[0]);
  await page.reload();
  await expect(page.getByRole("region", { name: "The page" }).getByRole("heading")).toHaveText([
    /1.*Paper beats screens/,
    /2.*Show the draft/,
  ]);
  await expect(paragraph(page, "Name the claim")).toHaveValue("Writing is thinking. Drafts stall without a claim.\nPaper first.");

  // The idea is deleted: its words stay, under a card that's gone.
  await admin.from("piece_ideas").delete().eq("piece_id", pieceId).eq("body", "Name the claim");
  await page.reload();
  const gone = page.getByRole("region", { name: "Written under a card that's gone" });
  await expect(gone.getByRole("textbox")).toHaveValue("Writing is thinking. Drafts stall without a claim.\nPaper first.");
});

test("A15 a page left open elsewhere cannot overwrite newer words, and says to reload", async ({ page, signedIn }) => {
  const { pieceId } = await seedChain(signedIn.id);
  await page.goto(`/pieces/${pieceId}/write`);
  const older = await page.context().newPage();
  await older.goto(`/pieces/${pieceId}/write`);

  await paragraph(page, "Name the claim").fill("Newer words.");
  await saved(page, "Name the claim");
  await paragraph(older, "Name the claim").fill("Older words.");
  await paragraph(older, "Show the draft").click();
  await expect(point(older, "Name the claim").getByText(/changed in another tab or window/)).toBeVisible();

  await point(older, "Name the claim").getByRole("button", { name: "Reload" }).click();
  await expect(paragraph(older, "Name the claim")).toHaveValue("Newer words.");
  const stored = await writingOf(pieceId);
  expect(stored.find((one) => one.under === "Name the claim")?.sentences.map((one) => one.text)).toEqual(["Newer words."]);
});
