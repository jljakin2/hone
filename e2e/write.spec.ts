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

/** The sentence Hone has marked as the one the cursor is in. */
function marked(page: Page, text: string) {
  return point(page, text).locator('[data-sentence="current"]');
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

test("points follow the board's arrows, with the current point's card beside the page", async ({ page, signedIn }) => {
  const { pieceId, paper } = await seedChain(signedIn.id);

  await page.goto(`/pieces/${pieceId}/write`);
  await expect(page.getByRole("navigation", { name: "Steps" }).getByRole("link", { name: "Write" })).toHaveAttribute(
    "aria-current",
    "step",
  );
  await expect(page.getByRole("textbox", { name: "Claim", exact: true })).toHaveValue("Think on paper first");

  // The points in the order the arrows set, numbered as Arrange numbers them.
  await expect(page.getByRole("complementary", { name: "Points" }).getByRole("listitem")).toHaveText([
    /1\s*Name the claim/,
    /2\s*Paper beats screens/,
    /3\s*Show the draft/,
  ]);
  await expect(page.getByRole("region", { name: "The page" }).getByRole("heading")).toHaveText([
    /1.*Name the claim/,
    /2.*Paper beats screens/,
    /3.*Show the draft/,
  ]);
  // What the arrows do not place is said, not guessed.
  const apart = page.getByRole("region", { name: "Not in the order" });
  await expect(apart.getByRole("heading", { level: 3 })).toHaveText([
    /On the board, no arrows yet.*A loose thought/,
    /In the tray.*Still in the tray/,
  ]);

  // The card for the point being written sits beside the page.
  const beside = page.getByRole("complementary", { name: "This point" });
  await expect(beside.getByRole("article", { name: "Idea: Name the claim" })).toBeVisible();
  await paragraph(page, "Paper beats screens").click();
  const note = beside.getByRole("article", { name: "Note: Paper beats screens" });
  await expect(note).toContainText("Note · Story");
  await expect(note).toContainText("Screens scatter attention.");
  await expect(note.getByRole("link", { name: "Open the note" })).toHaveAttribute(
    "href",
    `/notes/${paper}?piece=${pieceId}&step=write`,
  );
  await paragraph(page, "Show the draft").click();
  await expect(beside.getByRole("article", { name: "Idea: Show the draft" })).toBeVisible();

  // A point in the list takes the cursor to its paragraph.
  await page.getByRole("complementary", { name: "Points" }).getByRole("link", { name: /Paper beats screens/ }).click();
  await expect(paragraph(page, "Paper beats screens")).toBeFocused();

  // The note opens, and leads back to Write.
  await note.getByRole("link", { name: "Open the note" }).click();
  await page.getByRole("link", { name: "Back to the piece" }).click();
  await expect(page).toHaveURL(`/pieces/${pieceId}/write`);
});

test("a writer types a paragraph freely under each point, and it is kept", async ({ page, signedIn }) => {
  const { pieceId } = await seedChain(signedIn.id);
  await page.goto(`/pieces/${pieceId}/write`);

  const first = paragraph(page, "Name the claim");
  await first.click();
  await first.pressSequentially("Writing is thinking. Drafts stall without a claim.");
  await first.press("Enter");
  await first.pressSequentially("Paper first.");
  await saved(page, "Name the claim");
  await paragraph(page, "Show the draft").fill("Show the mess.");
  await saved(page, "Show the draft");

  await page.reload();
  await expect(paragraph(page, "Name the claim")).toHaveValue(
    "Writing is thinking. Drafts stall without a claim.\nPaper first.",
  );
  await expect(paragraph(page, "Show the draft")).toHaveValue("Show the mess.");
  const stored = await writingOf(pieceId);
  expect(stored.find((one) => one.under === "Name the claim")?.sentences.map((one) => one.text)).toEqual([
    "Writing is thinking.",
    "Drafts stall without a claim.",
    "Paper first.",
  ]);
});

test("a page left open elsewhere cannot overwrite newer words, and says to reload", async ({ page, signedIn }) => {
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

test("another try opens a box directly under the sentence and lists every try", async ({ page, signedIn }) => {
  const { pieceId } = await seedChain(signedIn.id);
  await page.goto(`/pieces/${pieceId}/write`);
  const field = paragraph(page, "Name the claim");
  await field.fill("First draft. The middle sentence. Last one.");

  // The cursor in a sentence marks it.
  await cursorAt(field, "First draft. The mid".length);
  await expect(marked(page, "Name the claim")).toHaveText("The middle sentence.");

  await field.press("ControlOrMeta+Enter");
  const box = tries(page);
  await expect(box).toBeVisible();
  // The box sits under the sentence, before the rest of the paragraph.
  const sentence = point(page, "Name the claim").locator("mark");
  await expect(sentence).toHaveText("The middle sentence.");
  const rest = point(page, "Name the claim").getByText("Last one.", { exact: true });
  const [above, middle, below] = await Promise.all([sentence.boundingBox(), box.boundingBox(), rest.boundingBox()]);
  expect(middle!.y).toBeGreaterThanOrEqual(above!.y + above!.height - 1);
  expect(below!.y).toBeGreaterThanOrEqual(middle!.y + middle!.height - 1);

  // The writer writes as many tries as they want; Hone writes none.
  const another = box.getByRole("textbox", { name: "Write another try" });
  await expect(another).toBeFocused();
  await expect(another).toHaveValue("");
  for (const attempt of ["The middle, again.", "A middle, once more.", "Middle, third time."]) {
    await another.fill(attempt);
    await another.press("Enter");
  }
  const list = box.getByRole("radiogroup", { name: "Which try goes in the piece" });
  await expect(list.getByRole("radio")).toHaveCount(4);
  await expect(list).toContainText(/Try 1.*The middle sentence\./);
  await expect(list).toContainText(/Try 4.*Middle, third time\./);
  await saved(page, "Name the claim");

  // Closing puts the cursor back after the sentence.
  await box.getByRole("button", { name: "Close the tries" }).click();
  await expect(box).toHaveCount(0);
  await expect(field).toBeFocused();
  expect(await field.evaluate((element: HTMLTextAreaElement) => element.selectionStart)).toBe(
    "First draft. The middle sentence.".length,
  );

  // The button opens it too.
  await point(page, "Name the claim").getByRole("button", { name: "Another try" }).click();
  await expect(tries(page).getByRole("radio")).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(tries(page)).toHaveCount(0);
});

test("the chosen try goes in the piece, and every other try stays in its history", async ({ page, signedIn }) => {
  const { pieceId } = await seedChain(signedIn.id);
  await page.goto(`/pieces/${pieceId}/write`);
  const field = paragraph(page, "Name the claim");
  await field.fill("First draft. The middle sentence. Last one.");
  await cursorAt(field, 20);
  await field.press("ControlOrMeta+Enter");
  const another = tries(page).getByRole("textbox", { name: "Write another try" });
  for (const attempt of ["The middle, again.", "A middle, once more."]) {
    await another.fill(attempt);
    await another.press("Enter");
  }

  // Chosen without a mouse: into the list, then the arrow keys.
  const list = tries(page).getByRole("radiogroup", { name: "Which try goes in the piece" });
  await list.getByRole("radio", { name: /^Try 1/ }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(list.getByRole("radio", { name: /^Try 2/ })).toBeChecked();
  await expect(list.getByRole("radio", { name: /^Try 2/ }).locator("xpath=ancestor::label")).toContainText(
    "In the piece",
  );
  await expect(point(page, "Name the claim").locator("mark")).toHaveText("The middle, again.");
  await tries(page).getByRole("button", { name: "Done" }).click();
  await expect(field).toHaveValue("First draft. The middle, again. Last one.");
  await saved(page, "Name the claim");

  // After a reload the choice holds and the others are still there to choose.
  await page.reload();
  await expect(paragraph(page, "Name the claim")).toHaveValue("First draft. The middle, again. Last one.");
  let stored = (await writingOf(pieceId)).find((one) => one.under === "Name the claim")!;
  expect(stored.sentences[1]).toEqual({
    text: "The middle, again.",
    tries: ["The middle sentence.", "The middle, again.", "A middle, once more."],
  });

  await cursorAt(paragraph(page, "Name the claim"), 20);
  await paragraph(page, "Name the claim").press("ControlOrMeta+Enter");
  await tries(page).getByRole("radio", { name: /^Try 3/ }).click();
  await tries(page).getByRole("button", { name: "Done" }).click();
  await expect(paragraph(page, "Name the claim")).toHaveValue("First draft. A middle, once more. Last one.");
  await saved(page, "Name the claim");
  stored = (await writingOf(pieceId)).find((one) => one.under === "Name the claim")!;
  expect(stored.sentences[1]).toEqual({
    text: "A middle, once more.",
    tries: ["The middle sentence.", "The middle, again.", "A middle, once more."],
  });
});

test("a sentence with history deleted from the text waits under Taken out and comes back with its tries", async ({
  page,
  signedIn,
}) => {
  const { pieceId } = await seedChain(signedIn.id);
  await page.goto(`/pieces/${pieceId}/write`);
  const field = paragraph(page, "Name the claim");
  await field.fill("One. Two. Three.");
  await cursorAt(field, 6);
  await field.press("ControlOrMeta+Enter");
  await tries(page).getByRole("textbox", { name: "Write another try" }).fill("Deux.");
  await tries(page).getByRole("textbox", { name: "Write another try" }).press("Enter");
  await page.keyboard.press("Escape");

  // Deleting the sentence from the text does not lose its tries.
  await field.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(5, 10));
  await field.press("Backspace");
  await expect(field).toHaveValue("One. Three.");
  const out = point(page, "Name the claim").getByText("Taken out (1)");
  await expect(out).toBeVisible();
  await saved(page, "Name the claim");
  await page.reload();

  await point(page, "Name the claim").getByText("Taken out (1)").click();
  const taken = point(page, "Name the claim").getByRole("list", { name: "Taken out" });
  await expect(taken).toContainText("Two.");
  await expect(taken).toContainText("2 tries");
  await taken.getByRole("button", { name: "Put back" }).click();
  await expect(paragraph(page, "Name the claim")).toHaveValue("One. Three. Two.");
  await expect(point(page, "Name the claim").getByText(/Taken out/)).toHaveCount(0);
  await saved(page, "Name the claim");

  const stored = (await writingOf(pieceId)).find((one) => one.under === "Name the claim")!;
  expect(stored.sentences.map((one) => one.tries)).toEqual([["One."], ["Three."], ["Two.", "Deux."]]);
  expect(stored.taken).toEqual([]);
});

test("a wrong split is fixed by joining or splitting, and stays fixed", async ({ page, signedIn }) => {
  const { pieceId } = await seedChain(signedIn.id);
  await page.goto(`/pieces/${pieceId}/write`);
  const field = paragraph(page, "Name the claim");
  await field.fill("Mr. Smith came home. He sat down");

  // Hone splits after "Mr." The writer joins the two back.
  await cursorAt(field, "Mr. Sm".length);
  await expect(marked(page, "Name the claim")).toHaveText("Smith came home.");
  await point(page, "Name the claim").getByRole("button", { name: "Join with previous" }).click();
  await cursorAt(field, "Mr. Sm".length);
  await expect(marked(page, "Name the claim")).toHaveText("Mr. Smith came home.");

  // Typing elsewhere in the sentence keeps the fix.
  await cursorAt(field, "Mr. Smith came".length);
  await page.keyboard.type(" back");
  await expect(marked(page, "Name the claim")).toHaveText("Mr. Smith came back home.");

  // A sentence Hone missed is split where the cursor is.
  await cursorAt(field, "Mr. Smith came back home. He sat ".length);
  await expect(marked(page, "Name the claim")).toHaveText("He sat down");
  await point(page, "Name the claim").getByRole("button", { name: "Split here" }).click();
  await saved(page, "Name the claim");

  await page.reload();
  await expect(paragraph(page, "Name the claim")).toHaveValue("Mr. Smith came back home. He sat down");
  const stored = (await writingOf(pieceId)).find((one) => one.under === "Name the claim")!;
  expect(stored.sentences.map((one) => one.text)).toEqual(["Mr. Smith came back home.", "He sat", "down"]);
  await cursorAt(paragraph(page, "Name the claim"), 2);
  await expect(marked(page, "Name the claim")).toHaveText("Mr. Smith came back home.");
});

test("words stay with their card when the order changes or the card leaves the piece", async ({ page, signedIn }) => {
  const { pieceId, cards } = await seedChain(signedIn.id);
  await page.goto(`/pieces/${pieceId}/write`);
  await paragraph(page, "Name the claim").fill("Under the claim.");
  await saved(page, "Name the claim");
  await paragraph(page, "Show the draft").fill("Under the draft.");
  await saved(page, "Show the draft");

  // The claim's card goes back to the tray: its words go with it.
  const admin = adminClient();
  await admin.from("board_cards").delete().eq("id", cards[0]);
  await page.reload();
  await expect(page.getByRole("region", { name: "The page" }).getByRole("heading")).toHaveText([
    /1.*Paper beats screens/,
    /2.*Show the draft/,
  ]);
  await expect(paragraph(page, "Name the claim")).toHaveValue("Under the claim.");
  await expect(paragraph(page, "Show the draft")).toHaveValue("Under the draft.");

  // The idea is deleted: its words stay, under a card that's gone.
  await admin.from("piece_ideas").delete().eq("piece_id", pieceId).eq("body", "Name the claim");
  await page.reload();
  const gone = page.getByRole("region", { name: "Written under a card that's gone" });
  await expect(gone.getByRole("textbox")).toHaveValue("Under the claim.");
});

test("on a phone the page is one column, each card opens under its point and a try still opens under its sentence", async ({
  page,
  signedIn,
}) => {
  const { pieceId } = await seedChain(signedIn.id);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/pieces/${pieceId}/write`);

  await expect(page.getByRole("complementary", { name: "Points" })).toBeHidden();
  await expect(page.getByRole("complementary", { name: "This point" })).toBeHidden();
  await point(page, "Paper beats screens").getByText("Card", { exact: true }).click();
  await expect(point(page, "Paper beats screens").getByRole("article", { name: "Note: Paper beats screens" })).toBeVisible();

  const field = paragraph(page, "Name the claim");
  await field.fill("One sentence here. Another one.");
  await cursorAt(field, 3);
  await point(page, "Name the claim").getByRole("button", { name: "Another try" }).click();
  await expect(tries(page)).toBeVisible();
  const box = await tries(page).boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
});
