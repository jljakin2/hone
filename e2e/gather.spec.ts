import type { Page } from "@playwright/test";

import { expect, test } from "./support/accounts";
import { seedNotes } from "./support/notes";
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

const tick = (page: Page, tag: string) => tags(page).getByRole("checkbox", { name: new RegExp(`^${tag}\\b`) });

test("A12 a writer ticks tags, adds notes to the piece once however fast they click, removes one, and leaving mid-save asks first", async ({ page, signedIn }) => {
  const [writing, paper, , loose] = await seedNotes(signedIn.id, [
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
  // A note comes out of the piece and stays a note.
  await gathered(page).getByRole("button", { name: "Remove An untagged hunch" }).click();
  await expect(gathered(page).getByRole("heading")).toHaveText("Gathered 1");
  await expect.poll(async () => (await pieceOf(pieceId)).notes).toEqual([writing]);

  // As fast as the writer can click, without waiting for each save, then straight away leaving.
  await underTags(page).getByRole("button", { name: "Add Paper beats screens" }).dblclick();
  await gathered(page).getByRole("button", { name: "Remove Writing is thinking" }).click();
  const asked = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await expect.poll(async () => (await pieceOf(pieceId)).notes, { timeout: 15_000 }).toEqual([paper]);
});
