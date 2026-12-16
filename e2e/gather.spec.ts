import type { Page } from "@playwright/test";

import { expect, test } from "./support/accounts";
import { seedLinks, seedNotes } from "./support/notes";
import { pieceOf, seedPiece } from "./support/pieces";

function tags(page: Page) {
  return page.getByRole("region", { name: "Tags" });
}

function underTags(page: Page) {
  return page.getByRole("list", { name: "Under the ticked tags" });
}

function gathered(page: Page) {
  return page.getByRole("region", { name: "Gathered" });
}

function stones(page: Page) {
  return page.getByRole("region", { name: "Stepping stones" });
}

const tick = (page: Page, tag: string) => tags(page).getByRole("checkbox", { name: new RegExp(`^${tag}\\b`) });

test("a writer ticks tags, sees the notes under them and adds any note to the piece", async ({ page, signedIn }) => {
  const [writing, , , loose] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea", tags: ["craft", "thinking"] },
    { title: "Paper beats screens", kind: "story", tags: ["thinking"] },
    { title: "Sleep on a draft", kind: "experiment", tags: ["habits"] },
    { title: "An untagged hunch", kind: "question" },
  ]);
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first" });

  await page.goto(`/pieces/${pieceId}/gather`);
  await expect(page.getByRole("navigation", { name: "Steps" }).getByRole("link", { name: "Gather" })).toHaveAttribute(
    "aria-current",
    "step",
  );
  // The writer's own tags, each with how many notes are under it.
  await expect(tags(page).getByRole("checkbox")).toHaveCount(3);
  await expect(tick(page, "thinking")).toHaveAccessibleName("thinking 2 notes");
  // Nothing is offered until a tag is ticked.
  await expect(page.getByText("Tick a tag to see the notes under it.")).toBeVisible();

  await tick(page, "thinking").check();
  await expect(page).toHaveURL(/[?&]tag=/);
  await expect(underTags(page).getByRole("link")).toHaveText([/^Paper beats screens/, /^Writing is thinking/]);
  await tick(page, "habits").check();
  await expect(underTags(page).getByRole("link")).toHaveText([
    /^Paper beats screens/,
    /^Sleep on a draft/,
    /^Writing is thinking/,
  ]);
  await tick(page, "habits").uncheck();
  await expect(underTags(page).getByRole("link")).toHaveCount(2);

  await underTags(page).getByRole("button", { name: "Add Writing is thinking" }).click();
  await expect(underTags(page).getByRole("listitem").filter({ hasText: "Writing is thinking" })).toContainText("Added");
  await expect(gathered(page).getByRole("link")).toHaveText([/^Writing is thinking/]);

  // Any note, tagged or not, can be found by title and added.
  const find = page.getByRole("combobox", { name: "Add a note by title" });
  await find.fill("hunch");
  await page.getByRole("option", { name: "An untagged hunch" }).click();
  await expect(gathered(page).getByRole("link")).toHaveText([/^Writing is thinking/, /^An untagged hunch/]);
  await expect.poll(async () => (await pieceOf(pieceId)).notes).toEqual([writing, loose].sort());

  // Ticked tags and what is gathered are still there after a reload.
  await page.reload();
  await expect(tick(page, "thinking")).toBeChecked();
  await expect(gathered(page).getByRole("heading")).toHaveText("Gathered 2");
  await expect(underTags(page).getByRole("button", { name: "Add Paper beats screens" })).toBeVisible();
});

test("stepping stones show around what has been gathered", async ({ page, signedIn }) => {
  const [writing, drafts, bet, paper] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea", tags: ["craft"] },
    { title: "Drafts stall without a claim", kind: "question" },
    { title: "A claim is a bet", kind: "idea" },
    { title: "Paper beats screens", kind: "story", tags: ["craft"] },
  ]);
  await seedLinks(signedIn.id, [
    [writing, drafts],
    [drafts, bet],
    [paper, bet],
  ]);
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first", notes: [writing] });

  await page.goto(`/pieces/${pieceId}/gather`);
  const map = stones(page);
  // The piece in the middle, what is gathered around it, and their links one step out.
  await expect(map.getByText("Think on paper first")).toBeVisible();
  await expect(map.getByRole("list", { name: "Gathered for this piece" }).getByRole("link")).toHaveText([
    "Writing is thinking",
  ]);
  await expect(map.getByRole("list", { name: "One step further" }).getByRole("link")).toHaveAccessibleName(
    "Drafts stall without a claim",
  );

  // Adding a note puts it on the map, with its own links further out.
  await tick(page, "craft").check();
  await underTags(page).getByRole("button", { name: "Add Paper beats screens" }).click();
  await expect(map.getByRole("list", { name: "Gathered for this piece" }).getByRole("link")).toHaveText([
    "Paper beats screens",
    "Writing is thinking",
  ]);
  await expect(map.getByRole("list", { name: "One step further" }).getByRole("link")).toHaveCount(2);

  // A stone opens its note, with a way back to this step. Nothing is added from the map.
  await map.getByRole("list", { name: "One step further" }).getByRole("link", { name: "A claim is a bet" }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("A claim is a bet");
  await page.getByRole("link", { name: "Back to the piece" }).click();
  // Back on Gather, with the same tag still ticked.
  await expect(page).toHaveURL(new RegExp(`/pieces/${pieceId}/gather\\?tag=`));
  await expect(tick(page, "craft")).toBeChecked();
  expect((await pieceOf(pieceId)).notes).toEqual([writing, paper].sort());
});

test("the gather step shows what has been gathered and a note can be removed", async ({ page, signedIn }) => {
  const [writing, paper] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea", tags: ["craft"] },
    { title: "Paper beats screens", kind: "story", tags: ["craft"] },
  ]);
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first", notes: [writing, paper] });

  await page.goto(`/pieces/${pieceId}/gather`);
  await expect(gathered(page).getByRole("heading")).toHaveText("Gathered 2");
  await expect(gathered(page).getByRole("link")).toHaveText([/^Paper beats screens/, /^Writing is thinking/]);

  await gathered(page).getByRole("button", { name: "Remove Writing is thinking" }).click();
  await expect(gathered(page).getByRole("link")).toHaveText([/^Paper beats screens/]);
  await expect(gathered(page).getByRole("heading")).toHaveText("Gathered 1");
  await expect.poll(async () => (await pieceOf(pieceId)).notes).toEqual([paper]);

  // The note is only out of the piece; it can be added again.
  await tick(page, "craft").check();
  await expect(underTags(page).getByRole("button", { name: "Add Writing is thinking" })).toBeVisible();

  await gathered(page).getByRole("button", { name: "Remove Paper beats screens" }).click();
  await expect(gathered(page).getByText("Nothing gathered yet.")).toBeVisible();
  await expect.poll(async () => (await pieceOf(pieceId)).notes).toEqual([]);
});

test("fast clicks gather a note once, and leaving while a save is pending asks first", async ({ page, signedIn }) => {
  const [writing, , sleep] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea", tags: ["craft"] },
    { title: "Paper beats screens", kind: "story", tags: ["craft"] },
    { title: "Sleep on a draft", kind: "experiment", tags: ["craft"] },
  ]);
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first" });

  await page.goto(`/pieces/${pieceId}/gather`);
  await tick(page, "craft").check();
  const add = (title: string) => underTags(page).getByRole("button", { name: `Add ${title}` });
  await expect(add("Writing is thinking")).toBeVisible();
  // As fast as the writer can click, without waiting for each save.
  await add("Writing is thinking").dblclick();
  await add("Paper beats screens").click();
  await add("Sleep on a draft").click();
  await gathered(page).getByRole("button", { name: "Remove Paper beats screens" }).click();

  const asked = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();

  await expect.poll(async () => (await pieceOf(pieceId)).notes, { timeout: 15_000 }).toEqual([writing, sleep].sort());
});

test("the step bar moves between ideas and gather, and a note opened from gather leads back to it", async ({
  page,
  signedIn,
}) => {
  const [writing] = await seedNotes(signedIn.id, [{ title: "Writing is thinking", kind: "idea" }]);
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first", notes: [writing] });

  await page.goto(`/pieces/${pieceId}`);
  const steps = page.getByRole("navigation", { name: "Steps" });
  await steps.getByRole("link", { name: "Gather" }).click();
  await expect(page).toHaveURL(`/pieces/${pieceId}/gather`);
  await expect(page.getByRole("heading", { name: "Gather", level: 1 })).toBeAttached();
  // The claim stays pinned and can be changed here too.
  const claim = page.getByRole("textbox", { name: "Claim" });
  await expect(claim).toHaveValue("Think on paper first");
  await expect(steps.getByRole("link", { name: "Arrange" })).toHaveAttribute("href", `/pieces/${pieceId}/arrange`);
  await expect(steps.getByRole("link", { name: "Write" })).toHaveAttribute("href", `/pieces/${pieceId}/write`);

  await gathered(page).getByRole("link", { name: "Writing is thinking" }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Writing is thinking");
  await page.getByRole("link", { name: "Back to the piece" }).click();
  await expect(page).toHaveURL(`/pieces/${pieceId}/gather`);

  await steps.getByRole("link", { name: "Ideas" }).click();
  await expect(page).toHaveURL(`/pieces/${pieceId}`);
  await expect(steps.getByRole("link", { name: "Ideas" })).toHaveAttribute("aria-current", "step");
});

test("on a phone, a tag name as long as allowed truncates and nothing scrolls sideways", async ({ page, signedIn }) => {
  const longest = `${"a-very-long-tag-name-".repeat(3)}`.slice(0, 60);
  await seedNotes(signedIn.id, [
    { title: "A note with a title long enough to need truncating on a narrow phone screen", kind: "idea", tags: [longest] },
  ]);
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first" });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/pieces/${pieceId}/gather`);
  await tick(page, longest).check();
  await underTags(page).getByRole("button", { name: /^Add / }).click();
  await expect(gathered(page).getByRole("button", { name: /^Remove / })).toBeInViewport();

  const sideways = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(sideways.scroll).toBeLessThanOrEqual(sideways.client);
});

test("a note found by title can be added even when many notes with that title are already gathered", async ({
  page,
  signedIn,
}) => {
  const drafts = await seedNotes(
    signedIn.id,
    Array.from({ length: 9 }, (_, i) => ({ title: `Draft ${i + 1}`, kind: "idea" })),
  );
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first", notes: drafts.slice(0, 8) });

  await page.goto(`/pieces/${pieceId}/gather`);
  await page.getByRole("combobox", { name: "Add a note by title" }).fill("draft");
  await page.getByRole("option", { name: "Draft 9" }).click();
  await expect(gathered(page).getByRole("heading")).toHaveText("Gathered 9");
});

test("unticking a tag takes its notes off the list at once, so none can be added on the way out", async ({ page, signedIn }) => {
  await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea", tags: ["craft"] },
    { title: "Sleep on a draft", kind: "experiment", tags: ["habits"] },
  ]);
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first" });

  await page.goto(`/pieces/${pieceId}/gather`);
  await tick(page, "craft").check();
  await tick(page, "habits").check();
  const sleep = underTags(page).getByRole("button", { name: "Add Sleep on a draft" });
  await expect(sleep).toBeEnabled();

  // Nothing reaches the server: the list follows the ticks on its own.
  await page.route("**/*", (route) => (route.request().method() === "GET" && !route.request().headers()["rsc"] ? route.continue() : route.abort()));
  await tick(page, "habits").uncheck();
  await expect(sleep).toBeHidden({ timeout: 100 });
  await expect(underTags(page).getByRole("button", { name: "Add Writing is thinking" })).toBeEnabled();
  await expect(page).toHaveURL(new RegExp(`/pieces/${pieceId}/gather\\?`));
  await page.unrouteAll({ behavior: "ignoreErrors" });
  expect((await pieceOf(pieceId)).notes).toEqual([]);
});

test("a note added while offline stays added, says it is retrying, and is gathered once the network is back", async ({
  page,
  context,
  signedIn,
}) => {
  const [writing] = await seedNotes(signedIn.id, [{ title: "Writing is thinking", kind: "idea", tags: ["craft"] }]);
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first" });
  await page.goto(`/pieces/${pieceId}/gather`);
  await tick(page, "craft").check();

  await context.setOffline(true);
  await underTags(page).getByRole("button", { name: "Add Writing is thinking" }).click();
  await expect(gathered(page).getByRole("status")).toHaveText("Not saved yet. Retrying.");
  await expect(underTags(page).getByRole("listitem").filter({ hasText: "Writing is thinking" })).toContainText("Added");
  await expect(gathered(page).getByRole("link")).toHaveText([/^Writing is thinking/]);
  await expect(page.getByRole("alert").filter({ hasText: /Try again/ })).toHaveCount(0);

  await context.setOffline(false);
  await expect.poll(async () => (await pieceOf(pieceId)).notes, { timeout: 15_000 }).toEqual([writing]);
  await expect(page.getByText("Not saved yet. Retrying.")).toHaveCount(0);
  await expect(gathered(page).getByRole("link")).toHaveText([/^Writing is thinking/]);
});
