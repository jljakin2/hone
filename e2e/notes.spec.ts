import type { Page } from "@playwright/test";

import { adminClient, expect, test } from "./support/accounts";
import { isLiveEditor, markdownOf } from "./support/editor";
import { capture, openInbox, rows } from "./support/inbox";
import { linksOf, seedLinks, seedNotes, tagsOfNote } from "./support/notes";

const noteUrl = /\/notes\/[0-9a-f-]{36}$/;

async function noteRow(id: string) {
  const { data, error } = await adminClient().from("notes").select("title, kind, source, body").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

const bodyOf = async (id: string) => (await noteRow(id))?.body;

// Words typed before the page has started up can be lost to it, so a test waits until it has.
async function openNote(page: Page, id: string) {
  await page.goto(`/notes/${id}`);
  await page.waitForLoadState("networkidle");
}

test("A7 a writer files a capture as a note, kept as plain Markdown, which saves itself through leaving, reloading, closing and going offline, then tags, finds, deletes and undoes it", async ({
  page,
  context,
  signedIn,
}) => {
  test.setTimeout(90_000);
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
  await page.getByRole("link", { name: "New capture" }).click();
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
  await expect.poll(() => markdownOf(page.getByLabel("Body"))).toBe(body);

  // The Markdown shows as it will read, its marks hidden off the cursor (decision 0022)...
  const words = page.getByRole("textbox", { name: "Body" });
  await expect.poll(() => isLiveEditor(words)).toBe(true);
  const claimLine = words.locator(".cm-line", { hasText: "The claim" });
  await expect(claimLine.locator(".cm-strong")).toHaveText("The claim");
  await expect(claimLine).toHaveText("•The claim is unclear");
  await expect(words.locator(".cm-quote")).toHaveText("A quote, kept as typed. Still.");
  // ...and come back where the cursor is.
  await claimLine.locator(".cm-strong").click();
  await expect(claimLine).toHaveText("•**The claim** is unclear");
  // A word selected and made italic from the toolbar, another bold by its key, then a quote from the slash list.
  await page.keyboard.press("End");
  for (let key = 0; key < "unclear".length; key++) await page.keyboard.press("Shift+ArrowLeft");
  await page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Italic" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  for (let key = 0; key < "- ".length; key++) await page.keyboard.press("ArrowRight");
  for (let key = 0; key < "The".length; key++) await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.type("/qu");
  await expect(page.getByRole("listbox", { name: "Blocks" }).getByRole("option")).toHaveText(["Quote>"]);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Kept");
  const formatted = `> Kept\n${body.replace("is unclear", "is *unclear*").replace("- The order", "- **The** order")}`;
  await expect.poll(() => markdownOf(words)).toBe(formatted);
  await expect.poll(() => bodyOf(id)).toBe(formatted);
  // Undone, the note is byte for byte what it was.
  for (let undo = 0; undo < 8 && (await markdownOf(words)) !== body; undo++) await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => bodyOf(id)).toBe(body);

  // Title, kind and source save themselves, with no Save button.
  await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add source" }).click();
  await page.getByRole("combobox", { name: "Source" }).fill("A talk on keeping notes");
  await page.getByRole("option", { name: "Use “A talk on keeping notes” as written" }).click();
  await page.getByLabel("Title").fill("Why my drafts stall");
  await page.getByRole("button", { name: "Kind: Question" }).click();
  await page.getByRole("menuitemradio", { name: "Idea" }).click();
  await expect
    .poll(() => noteRow(id))
    .toEqual({ title: "Why my drafts stall", kind: "idea", source: "A talk on keeping notes", body });
  await page.getByRole("button", { name: /^Source: A talk on keeping notes/ }).click();
  await page.getByRole("button", { name: "Remove source" }).click();
  await expect.poll(async () => (await noteRow(id))?.source).toBeNull();

  // Typed, then straight to another page.
  await openNote(page, id);
  await page.getByLabel("Body").fill("Typed, then left at once");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Primitives" }).click();
  await expect(page).toHaveURL("/notecards");
  await expect.poll(() => bodyOf(id)).toBe("Typed, then left at once");

  // Typed while every save is refused, then reloaded: the words come back and are sent.
  await openNote(page, id);
  await page.route("**/note-save", (route) => route.abort());
  await page.getByLabel("Body").fill("Reloaded before it reached the server");
  await expect(page.getByText("Not saved yet. Will retry.")).toBeVisible();
  await page.unrouteAll({ behavior: "wait" });
  await page.reload();
  await expect.poll(() => markdownOf(page.getByLabel("Body"))).toBe("Reloaded before it reached the server");
  await expect.poll(() => bodyOf(id)).toBe("Reloaded before it reached the server");

  // Typed, then the tab closed before the save went: the next page sends it.
  const other = await context.newPage();
  await openNote(other, id);
  await other.route("**/note-save", (route) => route.abort());
  await other.getByLabel("Body").fill("Written just before closing the tab");
  await other.close();
  await page.goto("/");
  await expect.poll(() => bodyOf(id)).toBe("Written just before closing the tab");

  // Typed offline: kept, and sent once the connection is back.
  await openNote(page, id);
  await expect.poll(() => markdownOf(page.getByLabel("Body"))).toBe("Written just before closing the tab");
  await context.setOffline(true);
  await page.getByLabel("Body").fill(body);
  await expect(page.getByText("Offline. Your words are kept on this device.")).toBeVisible();
  expect(await bodyOf(id)).toBe("Written just before closing the tab");
  await context.setOffline(false);
  await expect.poll(() => bodyOf(id), { timeout: 15_000 }).toBe(body);
  await expect(page.getByText("Offline. Your words are kept on this device.")).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Title")).toHaveValue("Why my drafts stall");
  await expect(page.getByRole("button", { name: "Kind: Idea" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add source" })).toBeVisible();

  // An existing tag added, a new one made, one removed.
  await page.getByRole("button", { name: "Add tag" }).click();
  const tags = page.getByRole("combobox", { name: "Tags" });
  await expect(page.getByRole("option", { name: "paper" })).toBeVisible();
  await page.getByRole("option", { name: "writing" }).click();
  await expect(page.getByRole("button", { name: "Remove writing" })).toBeVisible();
  await tags.fill("Thinking");
  await page.getByRole("option", { name: "Create “Thinking”" }).click();
  await expect(page.getByRole("button", { name: "Remove Thinking" })).toBeVisible();
  await expect.poll(() => tagsOfNote(id)).toEqual(["Thinking", "writing"]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Remove writing" }).click();
  await expect.poll(() => tagsOfNote(id)).toEqual(["Thinking"]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Remove Thinking" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove writing" })).toHaveCount(0);
  // The new tag is one of the writer's tags now, offered on other notes.
  await page.goto(`/notes/${otherId}`);
  await page.getByRole("button", { name: "Add a tag" }).click();
  await expect(page.getByRole("option", { name: "Thinking" })).toBeVisible();

  // Found by tag and by text search, which only Postgres runs.
  await page.goto("/notecards");
  const list = page.getByRole("list", { name: "Primitives" });
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await page.locator("[data-page-bar]").getByLabel("Tag", { exact: true }).click();
  await page.getByRole("option", { name: "paper", exact: true }).click();
  await expect(page).toHaveURL(/tag=/);
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await page.locator("[data-page-bar]").getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page).not.toHaveURL(/tag=/);
  await page.getByRole("searchbox", { name: "Search primitives" }).fill("notebook");
  await page.getByRole("searchbox", { name: "Search primitives" }).press("Enter");
  await expect(page).toHaveURL(/q=notebook/);
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByText("Two stops of writing by hand")).toBeVisible();
  await expect(list.getByText("Paper is where thinking happens")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search primitives" }).fill("drafts");
  await page.getByRole("searchbox", { name: "Search primitives" }).press("Enter");
  await expect(page).toHaveURL(/q=drafts/);
  await expect(list.getByRole("listitem")).toHaveCount(1);

  await list.getByRole("link", { name: /Why my drafts stall/ }).click();
  // Renamed, then Back: the list kept for Back shows the new title.
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Title").fill("Why my drafts still stall");
  await expect.poll(async () => (await noteRow(id))?.title).toBe("Why my drafts still stall");
  await page.goBack();
  await expect(list.getByRole("link", { name: /Why my drafts still stall/ })).toBeVisible();

  // Delete is in the "…" menu and goes straight through; Undo, in the toast, brings the note back with its tag and link, and opens it.
  await seedLinks(signedIn.id, [[id, otherId]]);
  await list.getByRole("link", { name: /Why my drafts still stall/ }).click();
  await expect(page.getByRole("button", { name: /Delete/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Primitive actions" }).click();
  await page.getByRole("menuitem", { name: "Delete primitive" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  // The writer is back on the list they came from, and the toast is there with them.
  await expect(page).toHaveURL(/\/notecards\?q=drafts$/);
  await expect(page.getByText("Primitive deleted")).toBeVisible();
  await expect.poll(() => noteRow(id)).toBeNull();
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Why my drafts still stall");
  await expect.poll(() => noteRow(id)).toMatchObject({ title: "Why my drafts still stall", body });
  expect(await tagsOfNote(id)).toEqual(["Thinking"]);
  expect(await linksOf(id)).toEqual([otherId]);

  // Left alone, the delete stands.
  await page.getByRole("button", { name: "Primitive actions" }).click();
  await page.getByRole("menuitem", { name: "Delete primitive" }).click();
  await expect(page).toHaveURL(/\/notecards/, { timeout: 15_000 });
  await expect(page.getByRole("link", { name: /Why my drafts still stall/ })).toHaveCount(0);
  const { count } = await adminClient().from("notes").select("*", { count: "exact", head: true }).eq("id", id);
  expect(count).toBe(0);
});
