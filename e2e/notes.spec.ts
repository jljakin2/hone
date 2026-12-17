import type { Page } from "@playwright/test";

import { adminClient, expect, test } from "./support/accounts";
import { capture, openInbox, rows } from "./support/inbox";
import { seedNotes, tagsOfNote } from "./support/notes";

const noteUrl = /\/notes\/[0-9a-f-]{36}$/;

async function pick(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test("A7 a writer files a capture as a note, kept as plain Markdown, then edits, tags, finds and deletes it", async ({
  page,
  signedIn,
}) => {
  const [, , otherId] = await seedNotes(signedIn.id, [
    { title: "Two stops of writing by hand", kind: "story", tags: ["paper"], body: "The notebook won." },
    { title: "Paper is where thinking happens", kind: "quote", tags: ["paper"], source: "A notebook maker" },
    { title: "Tagged elsewhere", kind: "idea", tags: ["writing"] },
    { title: "Unfiled thought", inInbox: true, tags: ["paper"] },
  ]);
  const markdown = [
    "Why drafts stall",
    "",
    "- **The claim** is unclear",
    "- The order of the points",
    "",
    "See [[Writing shows me what I think]] and #writing.",
    "",
    "> A quote, kept as typed.",
  ].join("\n");

  // Caught in place with New note, opened from its row in the inbox, written on and filed with a kind in one action.
  await page.goto("/essays");
  await page.getByRole("link", { name: "New note" }).click();
  await expect(capture(page)).toBeFocused();
  await capture(page).fill(markdown);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/essays");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Inbox" }).click();
  await expect(rows(page)).toHaveCount(2);
  await rows(page).first().getByRole("link", { name: "Why drafts stall" }).click();
  await expect(page).toHaveURL(noteUrl);
  const id = page.url().split("/").pop()!;
  await expect(page.getByRole("group", { name: "File as" })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Capture", exact: true }).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Still.");
  // The first line is the title unless the writer gives one.
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveAttribute("placeholder", "Why drafts stall");
  await page.getByRole("group", { name: "File as" }).getByRole("button", { name: "Question" }).click();
  await expect(page.getByLabel("Body")).toBeVisible();

  // The body is stored byte for byte as typed: plain Markdown, never trapped.
  const body = `${markdown} Still.`;
  await expect
    .poll(async () => (await adminClient().from("notes").select("title, kind, in_inbox, body, created_by").eq("id", id).single()).data)
    .toEqual({ title: "Why drafts stall", kind: "question", in_inbox: false, body, created_by: signedIn.id });
  // Only the seeded capture is left in the inbox.
  await openInbox(page);
  await expect(rows(page)).toHaveCount(1);
  await page.goto(`/notes/${id}`);
  await expect(page.getByLabel("Body")).toHaveValue(body);

  // Title, kind and source are edited and kept.
  await page.getByLabel("Source").fill("A talk on keeping notes");
  await page.getByLabel("Title").fill("Why my drafts stall");
  await pick(page, "Kind", "Idea");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(page.getByLabel("Title")).toHaveValue("Why my drafts stall");
  await expect(page.getByRole("combobox", { name: "Kind" })).toHaveText(/Idea/);
  await expect(page.getByLabel("Source")).toHaveValue("A talk on keeping notes");
  await page.getByLabel("Source").fill("");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(page.getByLabel("Source")).toHaveValue("");

  // An existing tag added, a new one made, one removed.
  const tags = page.getByRole("combobox", { name: "Tags" });
  await tags.click();
  await expect(page.getByRole("option", { name: "paper" })).toBeVisible();
  await page.getByRole("option", { name: "writing" }).click();
  await expect(page.getByRole("button", { name: "Remove writing" })).toBeVisible();
  await tags.fill("Thinking");
  await page.getByRole("option", { name: "Create “Thinking”" }).click();
  await expect(page.getByRole("button", { name: "Remove Thinking" })).toBeVisible();
  await expect.poll(() => tagsOfNote(id)).toEqual(["Thinking", "writing"]);
  await page.getByRole("button", { name: "Remove writing" }).click();
  await expect.poll(() => tagsOfNote(id)).toEqual(["Thinking"]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Remove Thinking" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove writing" })).toHaveCount(0);
  // The new tag is one of the writer's tags now, offered on other notes.
  await page.goto(`/notes/${otherId}`);
  await page.getByRole("combobox", { name: "Tags" }).click();
  await expect(page.getByRole("option", { name: "Thinking" })).toBeVisible();

  // Found by tag and by text search, which only Postgres runs.
  await page.goto("/notecards");
  const list = page.getByRole("list", { name: "Notes" });
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await pick(page, "Filter by tag", "paper");
  await expect(page).toHaveURL(/tag=/);
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await pick(page, "Filter by tag", "All tags");
  await expect(page).not.toHaveURL(/tag=/);
  await page.getByRole("searchbox", { name: "Search notes" }).fill("notebook");
  await page.getByRole("searchbox", { name: "Search notes" }).press("Enter");
  await expect(page).toHaveURL(/q=notebook/);
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByText("Two stops of writing by hand")).toBeVisible();
  await expect(list.getByText("Paper is where thinking happens")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search notes" }).fill("drafts");
  await page.getByRole("searchbox", { name: "Search notes" }).press("Enter");
  await expect(page).toHaveURL(/q=drafts/);
  await expect(list.getByRole("listitem")).toHaveCount(1);

  await list.getByRole("link", { name: /Why my drafts stall/ }).click();
  await page.getByRole("button", { name: "Delete note" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL("/notecards");
  await expect(page.getByRole("link", { name: /Why my drafts stall/ })).toHaveCount(0);
  const { count } = await adminClient().from("notes").select("*", { count: "exact", head: true }).eq("id", id);
  expect(count).toBe(0);
});
