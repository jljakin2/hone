import type { Locator, Page } from "@playwright/test";

import { adminClient, expect, test } from "./support/accounts";
import { isLiveEditor, markdownOf, selectIn } from "./support/editor";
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
  await selectIn(field, offset + 1);
  await field.press("ArrowLeft");
}

/** The paragraph's words as stored: plain Markdown, whether the field is still the textarea or the editor. */
async function hasWords(field: Locator, words: string) {
  await expect.poll(() => markdownOf(field)).toBe(words);
}

async function saved(page: Page, text: string) {
  await expect(point(page, text)).toBeVisible();
  // The app says so in one place for the whole page.
  await expect(page.locator('[data-slot="save-status"][data-state="saved"]')).toBeVisible();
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
  await hasWords(paragraph(page, "Name the claim"), "Writing is thinking. Drafts stall without a claim.\nPaper first.");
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
  const list = tries(page).getByRole("radiogroup", { name: "Which try goes in the atomic essay" });
  await list.getByRole("radio", { name: /^Try 1/ }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(list.getByRole("radio", { name: /^Try 2/ })).toBeChecked();
  await tries(page).getByRole("button", { name: "Done" }).click();
  await hasWords(field, "First draft. The middle, again. Last one.");
  await saved(page, "Show the draft");
  await page.reload();
  await hasWords(field, "First draft. The middle, again. Last one.");
  const history = ["The middle sentence.", "The middle, again.", "A middle, once more."];
  expect((await writingOf(pieceId)).find((one) => one.under === "Show the draft")!.sentences[1]).toEqual({
    text: "The middle, again.",
    tries: history,
  });

  // A sentence deleted from the text waits under Taken out, through a reload, and comes back with its tries.
  await selectIn(field, 13, 32);
  await field.press("Backspace");
  await hasWords(field, "First draft. Last one.");
  // The paragraph says what was taken out, and the bar offers it back at once.
  const marker = point(page, "Show the draft").getByRole("button", { name: "1 taken out" });
  await expect(marker).toBeVisible();
  await expect(page.getByText("Sentence taken out")).toBeVisible();
  await saved(page, "Show the draft");
  await page.reload();
  await marker.click();
  const taken = point(page, "Show the draft").getByRole("list", { name: "Taken out" });
  await expect(taken).toContainText("The middle, again.");
  await expect(taken).toContainText("3 tries");
  await taken.getByRole("button", { name: "Put back" }).click();
  await hasWords(field, "First draft. Last one. The middle, again.");
  await saved(page, "Show the draft");
  const stored = (await writingOf(pieceId)).find((one) => one.under === "Show the draft")!;
  expect(stored.sentences.map((one) => one.tries)).toEqual([["First draft."], ["Last one."], history]);
  expect(stored.taken).toEqual([]);

  // Markdown reads as it is typed, as in a note (decision 0023): a mark by its
  // key, one from the toolbar, a quote from the slash list. What is kept is the
  // plain Markdown, in sentences, each with its tries.
  const paper = paragraph(page, "Paper beats screens");
  await paper.click();
  await expect.poll(() => isLiveEditor(paper)).toBe(true);
  await page.keyboard.type("Paper holds it. Screens scatter.");
  await selectIn(paper, "Paper ".length, "Paper holds".length);
  await page.keyboard.press("ControlOrMeta+b");
  await selectIn(paper, "Paper **holds** ".length, "Paper **holds** it".length);
  await page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Italic" }).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/qu");
  await expect(page.getByRole("listbox", { name: "Blocks" }).getByRole("option")).toHaveText(["Quote>"]);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Think on paper.");
  const formatted = "Paper **holds** *it*. Screens scatter.\n> Think on paper.";
  await hasWords(paper, formatted);
  // Off the cursor the marks are hidden; on it, they show again.
  const firstLine = paper.locator(".cm-line").first();
  await expect(firstLine.locator(".cm-strong")).toHaveText("holds");
  await expect(firstLine).toHaveText("Paper holds it. Screens scatter.");
  await expect(paper.locator(".cm-quote")).toHaveText("> Think on paper.");
  await selectIn(paper, "Paper **ho".length);
  await expect(firstLine).toHaveText("Paper **holds** it. Screens scatter.");
  await expect(paper.locator(".cm-quote")).toHaveText("Think on paper.");
  await saved(page, "Paper beats screens");
  expect((await writingOf(pieceId)).find((one) => one.under === "Paper beats screens")!.sentences.map((one) => one.text)).toEqual([
    "Paper **holds** *it*.",
    "Screens scatter.",
    "> Think on paper.",
  ]);
  await page.reload();
  await hasWords(paragraph(page, "Paper beats screens"), formatted);

  // The claim's card goes back to the tray: its words go with it, out of the order.
  const admin = adminClient();
  await admin.from("board_cards").delete().eq("id", cards[0]);
  await page.reload();
  await expect(page.getByRole("region", { name: "The page" }).getByRole("heading")).toHaveText([
    /1.*Paper beats screens/,
    /2.*Show the draft/,
  ]);
  await hasWords(paragraph(page, "Name the claim"), "Writing is thinking. Drafts stall without a claim.\nPaper first.");

  // The idea is deleted: its words stay, under a card that's gone.
  await admin.from("piece_ideas").delete().eq("piece_id", pieceId).eq("body", "Name the claim");
  await page.reload();
  const gone = page.getByRole("region", { name: "Written under a card that's gone" });
  await hasWords(gone.getByRole("textbox"), "Writing is thinking. Drafts stall without a claim.\nPaper first.");
});

test("A15 a page left open elsewhere cannot overwrite newer words: both are kept, and the words the writer then chooses are the ones typing carries on from", async ({ page, signedIn }) => {
  const { pieceId } = await seedChain(signedIn.id);
  await page.goto(`/pieces/${pieceId}/write`);
  const older = await page.context().newPage();
  await older.goto(`/pieces/${pieceId}/write`);
  // Open and ready before the newer words are typed: a page still opening would take them up from this browser.
  await paragraph(older, "Name the claim").click();
  await expect.poll(() => isLiveEditor(paragraph(older, "Name the claim"))).toBe(true);

  await paragraph(page, "Name the claim").fill("Newer words.");
  await saved(page, "Name the claim");
  await paragraph(older, "Name the claim").fill("Older words.");
  await paragraph(older, "Show the draft").click();
  await expect(point(older, "Name the claim").getByText("Changed in two places. Both are kept.")).toBeVisible();
  await expect(point(older, "Name the claim").locator('[data-slot="kept-aside"]')).toContainText("Older words.");
  await hasWords(paragraph(older, "Name the claim"), "Newer words.");
  const stored = async () => (await writingOf(pieceId)).find((one) => one.under === "Name the claim")?.sentences.map((one) => one.text);
  expect(await stored()).toEqual(["Newer words."]);

  // The writer chooses the older page's words: the field shows them, the server takes them, and typing carries on from them.
  await point(older, "Name the claim").getByRole("button", { name: "Use these words" }).click();
  await hasWords(paragraph(older, "Name the claim"), "Older words.");
  await expect.poll(stored).toEqual(["Older words."]);
  await paragraph(older, "Name the claim").click();
  await older.keyboard.press("ControlOrMeta+End");
  await older.keyboard.type(" And more.");
  await expect.poll(stored).toEqual(["Older words.", "And more."]);
  await expect(older.locator('[data-slot="kept-aside"]')).toHaveCount(0);
});

test("A20 Cmd or Ctrl+[ mid-sentence saves the words before going back, ] comes forward to them, and offline the key never leaves unsaved words", async ({
  page,
  signedIn,
}) => {
  const { pieceId } = await seedChain(signedIn.id);
  await page.goto(`/pieces/${pieceId}/arrange`);
  await page.getByRole("navigation", { name: "Steps" }).getByRole("link", { name: /write/i }).click();
  await expect(page).toHaveURL(new RegExp(`/pieces/${pieceId}/write$`));
  const first = paragraph(page, "Name the claim");
  await first.click();
  await expect.poll(() => isLiveEditor(first)).toBe(true);
  await first.pressSequentially("Half a sente");
  // At once, mid-word, before the pause that would save it.
  await page.keyboard.press("ControlOrMeta+BracketLeft");
  await expect(page).toHaveURL(new RegExp(`/pieces/${pieceId}/arrange$`));
  // Saved before the page changed, not after.
  const stored = (await writingOf(pieceId)).find((one) => one.under === "Name the claim");
  expect(stored?.sentences.map((one) => one.text)).toEqual(["Half a sente"]);

  await page.keyboard.press("ControlOrMeta+BracketRight");
  await expect(page).toHaveURL(new RegExp(`/pieces/${pieceId}/write$`));
  await hasWords(paragraph(page, "Name the claim"), "Half a sente");

  // Offline, the save cannot land: the key, pressed twice, never leaves the page.
  const again = paragraph(page, "Name the claim");
  await again.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.context().setOffline(true);
  await page.keyboard.type("nce. Kept offline.");
  await page.keyboard.press("ControlOrMeta+BracketLeft");
  await expect(page.getByRole("status").filter({ hasText: "Offline. Your words are kept on this device." })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+BracketLeft");
  await page.waitForTimeout(1000);
  await expect(page).toHaveURL(new RegExp(`/pieces/${pieceId}/write$`));
  await page.context().setOffline(false);
  await saved(page, "Name the claim");
  await page.reload();
  await hasWords(paragraph(page, "Name the claim"), "Half a sentence. Kept offline.");
});
