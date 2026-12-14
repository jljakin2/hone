import type { Page } from "@playwright/test";

import { adminClient, expect, test } from "./support/accounts";
import { seedNotes, tagsOfNote } from "./support/notes";

const noteUrl = /\/notes\/[0-9a-f-]{36}$/;

async function pick(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

function noteList(page: Page) {
  return page.getByRole("list", { name: "Notes" });
}

test("a writer creates, edits and deletes a note with a title, body, source and kind", async ({
  page,
  signedIn,
}) => {
  void signedIn;
  await page.goto("/notecards");
  await page.getByRole("main").getByRole("link", { name: "New note" }).click();

  await page.getByLabel("Title").fill("A note is a letter to a later self");
  await pick(page, "Kind", "Quote");
  await page.getByLabel("Source").fill("A talk on keeping notes");
  await page.getByLabel("Body").fill("Written so it still makes sense later.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(noteUrl);

  await page.reload();
  await expect(page.getByLabel("Title")).toHaveValue("A note is a letter to a later self");
  await expect(page.getByRole("combobox", { name: "Kind" })).toHaveText(/Quote/);
  await expect(page.getByLabel("Source")).toHaveValue("A talk on keeping notes");
  await expect(page.getByLabel("Body")).toHaveValue("Written so it still makes sense later.");

  await page.getByLabel("Title").fill("A note is a letter to my later self");
  await pick(page, "Kind", "Idea");
  await page.getByLabel("Source").fill("");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved");

  await page.reload();
  await expect(page.getByLabel("Title")).toHaveValue("A note is a letter to my later self");
  await expect(page.getByRole("combobox", { name: "Kind" })).toHaveText(/Idea/);
  await expect(page.getByLabel("Source")).toHaveValue("");

  await page.goto("/notecards");
  await noteList(page).getByRole("link", { name: /A note is a letter to my later self/ }).click();
  await page.getByRole("button", { name: "Delete note" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

  await expect(page).toHaveURL("/notecards");
  await expect(page.getByRole("link", { name: /A note is a letter to my later self/ })).toHaveCount(0);
});

test("a note with a long unbroken title can still be deleted", async ({ page, signedIn }) => {
  const [noteId] = await seedNotes(signedIn.id, [{ title: "x".repeat(300), kind: "idea" }]);

  await page.goto(`/notes/${noteId}`);
  await page.getByRole("button", { name: "Delete note" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Delete this note?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("button", { name: "Delete" })).toBeInViewport({ ratio: 1 });

  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL("/notecards");
  const { count } = await adminClient().from("notes").select("*", { count: "exact", head: true }).eq("id", noteId);
  expect(count).toBe(0);
});

test("the body is stored as plain Markdown text", async ({ page, signedIn }) => {
  const markdown = [
    "# Why drafts stall",
    "",
    "- **The claim** is unclear",
    "- The order of the points",
    "",
    "See [[Writing shows me what I think]] and #writing.",
    "",
    "> A quote, kept as typed.",
  ].join("\n");

  await page.goto("/notes/new");
  await page.getByLabel("Title").fill("Why drafts stall");
  await pick(page, "Kind", "Question");
  await page.getByLabel("Body").fill(markdown);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(noteUrl);
  const id = page.url().split("/").pop()!;

  const { data, error } = await adminClient()
    .from("notes")
    .select("body, created_by")
    .eq("id", id)
    .single();
  expect(error).toBeNull();
  expect(data).toEqual({ body: markdown, created_by: signedIn.id });

  await page.reload();
  await expect(page.getByLabel("Body")).toHaveValue(markdown);
});

test("a note jotted in the inbox lands in the inbox", async ({ page, signedIn }) => {
  void signedIn;
  await page.goto("/inbox");
  await page.getByLabel("Jot a note").fill("Ask Ana about the train notebook");
  await page.getByLabel("Jot a note").press("Enter");

  await expect(noteList(page).getByRole("link", { name: /Ask Ana about the train notebook/ })).toBeVisible();
  await expect(page.getByLabel("Jot a note")).toHaveValue("");

  await page.goto("/notecards");
  await expect(page.getByRole("link", { name: /Ask Ana about the train notebook/ })).toHaveCount(0);

  // Filing it: the writer gives it a kind and moves it out of the inbox.
  await page.goto("/inbox");
  await noteList(page).getByRole("link", { name: /Ask Ana about the train notebook/ }).click();
  await pick(page, "Kind", "Story");
  await page.getByRole("button", { name: "Move to Notecards" }).click();
  await expect(page.getByRole("status")).toHaveText("Moved to Notecards");

  await page.goto("/notecards");
  await expect(noteList(page).getByRole("link", { name: /Ask Ana about the train notebook/ })).toBeVisible();
  await page.goto("/inbox");
  await expect(page.getByRole("link", { name: /Ask Ana about the train notebook/ })).toHaveCount(0);
});

test("a writer adds an existing tag, creates a new tag and removes one", async ({
  page,
  signedIn,
}) => {
  const [noteId] = await seedNotes(signedIn.id, [
    { title: "The notebook on the train", kind: "story" },
    { title: "Tagged elsewhere", kind: "idea", tags: ["writing", "paper"] },
  ]);

  await page.goto(`/notes/${noteId}`);
  const tags = page.getByRole("combobox", { name: "Tags" });

  await tags.click();
  await expect(page.getByRole("option", { name: "paper" })).toBeVisible();
  await page.getByRole("option", { name: "writing" }).click();
  await expect(page.getByRole("button", { name: "Remove writing" })).toBeVisible();

  await tags.fill("Thinking");
  await page.getByRole("option", { name: 'Create “Thinking”' }).click();
  await expect(page.getByRole("button", { name: "Remove Thinking" })).toBeVisible();
  await expect.poll(() => tagsOfNote(noteId)).toEqual(["Thinking", "writing"]);

  await page.getByRole("button", { name: "Remove writing" }).click();
  await expect(page.getByRole("button", { name: "Remove writing" })).toHaveCount(0);
  await expect.poll(() => tagsOfNote(noteId)).toEqual(["Thinking"]);

  await page.reload();
  await expect(page.getByRole("button", { name: "Remove Thinking" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove writing" })).toHaveCount(0);

  // The new tag is one of the writer's tags now, offered on other notes.
  await page.goto("/notecards");
  await noteList(page).getByRole("link", { name: /Tagged elsewhere/ }).click();
  await page.getByRole("combobox", { name: "Tags" }).click();
  await expect(page.getByRole("option", { name: "Thinking" })).toBeVisible();
});

test("pressing Escape after making a tag keeps every tag on the note", async ({ page, signedIn }) => {
  const [noteId] = await seedNotes(signedIn.id, [{ title: "Two tags already", kind: "idea", tags: ["alpha", "beta"] }]);

  await page.goto(`/notes/${noteId}`);
  const tags = page.getByRole("combobox", { name: "Tags" });
  await tags.click();
  await tags.fill("delta");
  await page.getByRole("option", { name: "Create “delta”" }).click();
  await expect(page.getByRole("button", { name: "Remove delta" })).toBeVisible();
  await expect.poll(() => tagsOfNote(noteId)).toEqual(["alpha", "beta", "delta"]);

  await tags.press("Escape");
  for (const name of ["alpha", "beta", "delta"]) {
    await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  }
  await expect.poll(() => tagsOfNote(noteId)).toEqual(["alpha", "beta", "delta"]);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(3);
});

test("notes are listed by kind, by tag and by text search", async ({ page, signedIn }) => {
  await seedNotes(signedIn.id, [
    { title: "Two stops of writing by hand", kind: "story", tags: ["paper"], body: "The notebook won." },
    { title: "Why do drafts stall?", kind: "question" },
    { title: "Paper is where thinking happens", kind: "quote", tags: ["paper"], source: "A notebook maker" },
    { title: "Unfiled thought", inInbox: true, tags: ["paper"] },
  ]);

  await page.goto("/notecards");
  const list = noteList(page);
  await expect(list.getByRole("listitem")).toHaveCount(3);

  await pick(page, "Filter by kind", "Question");
  await expect(page).toHaveURL(/kind=question/);
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByText("Why do drafts stall?")).toBeVisible();

  await pick(page, "Filter by kind", "All kinds");
  await expect(page).not.toHaveURL(/kind=/);
  await pick(page, "Filter by tag", "paper");
  await expect(page).toHaveURL(/tag=/);
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByText("Two stops of writing by hand")).toBeVisible();
  await expect(list.getByText("Paper is where thinking happens")).toBeVisible();

  await pick(page, "Filter by tag", "All tags");
  await expect(page).not.toHaveURL(/tag=/);
  await page.getByRole("searchbox", { name: "Search notes" }).fill("notebook");
  await page.getByRole("searchbox", { name: "Search notes" }).press("Enter");
  await expect(page).toHaveURL(/q=notebook/);
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByText("Two stops of writing by hand")).toBeVisible();
  await expect(list.getByText("Paper is where thinking happens")).toBeVisible();

  await page.getByRole("searchbox", { name: "Search notes" }).fill("stall");
  await page.getByRole("searchbox", { name: "Search notes" }).press("Enter");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByText("Why do drafts stall?")).toBeVisible();
});
