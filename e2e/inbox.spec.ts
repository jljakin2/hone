import type { Locator, Page } from "@playwright/test";

import { adminClient, expect, linkCookiesOf, signInThroughPage, test, type Account } from "./support/accounts";
import { imageFilesUnder, onePixelPng } from "./support/images";
import { seedNotes, workspaceIdOf } from "./support/notes";

// The inbox as a pile (decision 0015): no save step, no form, any form of thing.

const capture = (page: Page) => page.getByRole("textbox", { name: "New capture" });
const pile = (page: Page) => page.getByRole("list", { name: "Captures" });
// The pile's own items, not the list of links inside a card.
const cards = (page: Page) => pile(page).locator(":scope > li");
const cardText = (card: Locator) => card.getByRole("textbox", { name: "Capture", exact: true });

/** The photo button, as a phone's camera or a computer's file picker answers it. */
async function pickPhoto(page: Page) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a photo" }).click();
  await (await chooser).setFiles({ name: "photo.png", mimeType: "image/png", buffer: onePixelPng() });
}

/** The inbox, once the cursor is in the empty space: the moment a writer starts typing. */
async function openInbox(page: Page) {
  await page.goto("/inbox");
  await expect(capture(page)).toBeFocused();
}

async function notesOf(accountId: string) {
  const { data, error } = await adminClient()
    .from("notes")
    .select("id, title, body, kind, in_inbox, created_at")
    .eq("workspace_id", await workspaceIdOf(accountId))
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

async function pasteImage(target: Locator, name: string) {
  const bytes = [...onePixelPng()];
  await target.evaluate(
    (element, { bytes, name }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)], name, { type: "image/png" }));
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
    },
    { bytes, name },
  );
}

test("landing on Inbox puts the cursor in a growing multi-line capture, and what was typed survives a reload", async ({
  page,
  signedIn,
}) => {
  void signedIn;
  await openInbox(page);
  const field = capture(page);
  expect(await field.evaluate((element) => element.tagName)).toBe("TEXTAREA");
  const before = (await field.boundingBox())!.height;

  await page.keyboard.type("The bridge hums at night");
  await page.keyboard.press("Enter");
  await page.keyboard.type("like a held note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("and I keep thinking about it");
  for (const line of ["on the way home", "past the river", "under the lights"]) {
    await page.keyboard.press("Enter");
    await page.keyboard.type(line);
  }
  expect((await field.boundingBox())!.height).toBeGreaterThan(before);

  // Reloaded straight away, before any pause in the typing.
  await page.reload();
  await expect(cardText(cards(page).first())).toHaveValue(
    "The bridge hums at night\nlike a held note\nand I keep thinking about it\non the way home\npast the river\nunder the lights",
  );
  await expect(capture(page)).toHaveValue("");

  // And when the writer walks away mid-thought.
  await capture(page).pressSequentially("Half a thought");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(cardText(cards(page).first())).toHaveValue("Half a thought");
});

test("pressing N on any page and New note both land in the capture, never a form", async ({ page, signedIn }) => {
  void signedIn;
  await page.goto("/notecards");
  await page.locator("body").press("n");
  await expect(page).toHaveURL("/inbox");
  await expect(capture(page)).toBeFocused();

  await page.goto("/essays");
  await page.getByRole("link", { name: "New note" }).click();
  await expect(page).toHaveURL("/inbox");
  await expect(capture(page)).toBeFocused();

  // Already on the inbox: the cursor goes back to the empty space.
  await page.getByRole("heading", { name: "Inbox" }).click();
  await expect(capture(page)).not.toBeFocused();
  await page.keyboard.press("n");
  await expect(capture(page)).toBeFocused();
  await expect(capture(page)).toHaveValue("");

  // N while typing is just a letter.
  await page.keyboard.type("nnn");
  await expect(capture(page)).toHaveValue("nnn");

  await page.goto("/notes/new");
  await expect(page).toHaveURL("/inbox");
});

test("there is no save step: you type and it's in the pile, and typing again starts the next one", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  const main = page.getByRole("main");
  await expect(main.getByRole("button", { name: /^(save|add|add to inbox|done|submit)$/i })).toHaveCount(0);

  await page.keyboard.type("A loose thought");
  // Kept within a second of the last key, with nothing pressed to save it.
  await expect
    .poll(async () => (await notesOf(signedIn.id)).map((note) => note.body), { timeout: 1500 })
    .toEqual(["A loose thought"]);

  // Clicking away ends it where it is: it settles into the pile.
  await page.getByRole("heading", { name: "Inbox" }).click();
  await expect(cardText(cards(page).first())).toHaveValue("A loose thought");
  await expect(capture(page)).toHaveValue("");

  // Typing in the empty space again starts the next card; Escape ends it.
  await capture(page).click();
  await page.keyboard.type("Another one");
  await page.keyboard.press("Escape");
  await expect(cards(page)).toHaveCount(2);
  await expect(cardText(cards(page).nth(0))).toHaveValue("Another one");
  await expect(cardText(cards(page).nth(1))).toHaveValue("A loose thought");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Emptying a card's words takes it away, with an undo and no question asked.
  await cardText(cards(page).nth(1)).fill("");
  await page.keyboard.press("Escape");
  await expect(cards(page).filter({ has: page.getByRole("textbox") })).toHaveCount(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(cardText(cards(page).nth(1))).toHaveValue("A loose thought");
  await expect.poll(async () => (await notesOf(signedIn.id)).map((note) => note.body)).toEqual([
    "Another one",
    "A loose thought",
  ]);
});

test("a pasted link becomes a link card with the page's title and site", async ({ page, signedIn }) => {
  const url = "https://example.com/hone-e2e/reading-slowly";
  // The server reads the page once; here the reading is already done, so the
  // test does not depend on the open web.
  const seeded = await adminClient()
    .from("link_previews")
    .insert({ workspace_id: await workspaceIdOf(signedIn.id), url, title: "Reading slowly", site_name: "Example Reading" });
  if (seeded.error) throw seeded.error;

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await openInbox(page);
  await page.evaluate((text) => navigator.clipboard.writeText(text), url);
  await page.keyboard.press("ControlOrMeta+V");
  await page.keyboard.press("Escape");

  const link = cards(page).first().getByRole("link", { name: /Reading slowly/ });
  await expect(link).toBeVisible();
  await expect(link).toContainText("Example Reading");
  await expect(link).toHaveAttribute("href", url);
});

test("pasted, dropped and picked images become image cards, with words and a link in the same capture", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  await page.keyboard.type("Seen on the walk https://example.com/hone-e2e/walk");

  await pasteImage(capture(page), "pasted.png");
  await pickPhoto(page);
  await expect(page.getByRole("img", { name: "Image in this capture" })).toHaveCount(2);
  await page.keyboard.press("Escape");

  const card = cards(page).first();
  await expect(cardText(card)).toHaveValue("Seen on the walk https://example.com/hone-e2e/walk");
  await expect(card.getByRole("img", { name: "Image in this capture" })).toHaveCount(2);
  await expect(card.getByRole("link", { name: /example\.com/ })).toBeVisible();

  // Dropped anywhere on the page with no card open, an image is a card of its own.
  await page.getByRole("heading", { name: "Inbox" }).click();
  const bytes = [...onePixelPng()];
  await page.locator("main").evaluate((element, bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], "dropped.png", { type: "image/png" }));
    for (const type of ["dragenter", "dragover", "drop"]) {
      element.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }
  }, bytes);
  await expect(cards(page)).toHaveCount(2);
  await expect(cards(page).first().getByRole("img", { name: "Image in this capture" })).toHaveCount(1);

  const workspace = await workspaceIdOf(signedIn.id);
  await expect.poll(async () => (await imageFilesUnder([workspace])).length).toBe(3);
  // Each image is kept once its file is stored and its place in the capture recorded.
  await expect
    .poll(async () => (await adminClient().from("note_images").select("id").eq("workspace_id", workspace)).data?.length)
    .toBe(3);
  await page.reload();
  await expect(cards(page).nth(1).getByRole("img", { name: "Image in this capture" })).toHaveCount(2);
  await expect(cards(page).nth(1).getByRole("img", { name: "Image in this capture" }).first()).toHaveJSProperty(
    "naturalWidth",
    1,
  );
});

test("the inbox is a loose wall of mixed cards, newest first, not rows", async ({ page, signedIn }) => {
  await seedNotes(signedIn.id, [
    { title: "", body: "Oldest, a short line", inInbox: true },
    { title: "Heard on the train", inInbox: true },
    { title: "", body: "One more", inInbox: true },
    { title: "", body: "A longer thought that runs on.\n\nIt has a second paragraph, and a third line\nand a fourth.", inInbox: true },
    { title: "", body: "Newest", inInbox: true },
    { title: "Filed already", kind: "idea", body: "Not in the inbox" },
  ]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInbox(page);

  await expect(cards(page)).toHaveCount(5);
  await expect(cardText(cards(page).nth(0))).toHaveValue("Newest");
  await expect(cardText(cards(page).nth(4))).toHaveValue("Oldest, a short line");
  // A title shows only where the writer gave one; no kinds.
  await expect(cards(page).nth(3)).toContainText("Heard on the train");
  await expect(pile(page)).not.toContainText(/Idea|Question|Story|Untitled/);

  // Side by side across the top, newest at the left, then on down.
  const boxes = await Promise.all([0, 1, 2].map(async (n) => (await cards(page).nth(n).boundingBox())!));
  expect(boxes[0].x).toBeLessThan(boxes[1].x);
  expect(boxes[1].x).toBeLessThan(boxes[2].x);
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  // Not rows: the cards keep their own heights.
  expect(boxes[1].height).toBeGreaterThan(boxes[0].height + 20);
});

test("on a phone the capture sits under the thumb with a photo button, the pile above", async ({ page, signedIn }) => {
  await seedNotes(signedIn.id, [{ title: "", body: "Already here", inInbox: true }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await openInbox(page);

  const field = (await capture(page).boundingBox())!;
  const photo = (await page.getByRole("button", { name: "Add a photo" }).boundingBox())!;
  expect(field.y + field.height).toBeGreaterThan(844 - 96);
  expect(photo.y + photo.height).toBeGreaterThan(844 - 96);
  expect((await cards(page).first().boundingBox())!.y).toBeLessThan(field.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("picking up a card lets you keep writing it and file it with a kind in one action", async ({ page, signedIn }) => {
  await openInbox(page);
  await page.keyboard.type("Paper is slower\nso I think more");
  await page.keyboard.press("Escape");

  const card = cards(page).first();
  // At rest, a card is words alone.
  await expect(card.getByRole("group", { name: "File as" })).toHaveCount(0);

  await cardText(card).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" on paper");
  const title = card.getByRole("textbox", { name: "Title" });
  await expect(title).toHaveAttribute("placeholder", "Paper is slower");
  await card.getByRole("group", { name: "File as" }).getByRole("button", { name: "Idea" }).click();

  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Filed to Notes");
  // Filed on the screen at once; the server catches up behind.
  await expect
    .poll(async () => (await notesOf(signedIn.id))[0])
    .toMatchObject({
      title: "Paper is slower",
      kind: "idea",
      in_inbox: false,
      body: "Paper is slower\nso I think more on paper",
    });

  await page.goto("/notecards");
  await expect(page.getByRole("link", { name: /Paper is slower/ })).toBeVisible();
});

test("a capture with only an image asks for a title when filed, in place, and Enter files it", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  await pickPhoto(page);
  await expect(page.getByRole("img", { name: "Image in this capture" })).toHaveCount(1);
  await page.keyboard.press("Escape");

  const card = cards(page).first();
  await card.getByRole("img", { name: "Image in this capture" }).click();
  await card.getByRole("group", { name: "File as" }).getByRole("button", { name: "Quote" }).click();
  const title = card.getByRole("textbox", { name: "Title" });
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The kind already picked is remembered: typing the title and Enter files it.
  await title.fill("A sign by the river");
  await title.press("Enter");
  await expect(cards(page)).toHaveCount(0);
  await expect
    .poll(async () => (await notesOf(signedIn.id))[0])
    .toMatchObject({ title: "A sign by the river", kind: "quote", in_inbox: false });
});

test("nothing waits on the server: with every save held back a second, a card, an image and filing all show within 100ms", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  // Every server action and upload is held back a second on purpose.
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "GET") await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });

  // Typing, then clicking away: the card is in the pile at once.
  await page.keyboard.type("Quick thought");
  const settled = await page.evaluate(async () => {
    const start = performance.now();
    (document.activeElement as HTMLElement).blur();
    const inPile = () =>
      [...document.querySelectorAll<HTMLTextAreaElement>('ul[aria-label="Captures"] > li textarea')].some(
        (text) => text.value === "Quick thought",
      );
    while (!inPile()) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  expect(settled).toBeLessThan(100);

  // A pasted image shows in its card at once, from the writer's own file.
  const bytes = [...onePixelPng()];
  await capture(page).focus();
  const pasted = await capture(page).evaluate(async (element, bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], "pasted.png", { type: "image/png" }));
    const start = performance.now();
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
    const box = element.closest("[data-capture]")!;
    while (!box.querySelector('img[alt="Image in this capture"]')) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  }, bytes);
  expect(pasted).toBeLessThan(100);
  await page.keyboard.press("Escape");

  // Filing leaves the pile at once.
  const card = cards(page).filter({ has: page.getByRole("textbox", { name: "Capture", exact: true }) }).last();
  await cardText(card).click();
  const filed = await card.getByRole("button", { name: "Idea" }).evaluate(async (button) => {
    const list = document.querySelector('ul[aria-label="Captures"]')!;
    const before = list.children.length;
    const start = performance.now();
    (button as HTMLButtonElement).click();
    while (list.children.length >= before) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  expect(filed).toBeLessThan(100);

  // And the server catches up behind.
  await expect
    .poll(async () => (await notesOf(signedIn.id)).find((note) => note.body === "Quick thought")?.in_inbox, { timeout: 10_000 })
    .toBe(false);
  await expect.poll(async () => (await notesOf(signedIn.id)).length, { timeout: 10_000 }).toBe(2);
  await page.unrouteAll({ behavior: "wait" });
});

test("an image picked just before a reload comes back in its card, recorded, with no stray file", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  // Every save is held back, so the reload comes before any of it lands.
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "GET") await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue().catch(() => undefined);
  });
  await pickPhoto(page);
  await expect(page.getByRole("img", { name: "Image in this capture" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.reload();

  await expect(cards(page).first().getByRole("img", { name: "Image in this capture" })).toHaveCount(1);
  const workspace = await workspaceIdOf(signedIn.id);
  const recorded = async () =>
    (await adminClient().from("note_images").select("id").eq("workspace_id", workspace)).data?.length;
  await expect.poll(recorded, { timeout: 15_000 }).toBe(1);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await page.reload();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first().getByRole("img", { name: "Image in this capture" })).toHaveCount(1);
  expect(await notesOf(signedIn.id)).toHaveLength(1);
  expect(await imageFilesUnder([workspace])).toHaveLength(1);
});

test("words not yet saved stay with the writer who typed them, not the next one to sign in", async ({
  page,
  baseURL,
  signedIn,
  workerAccount,
  account,
}) => {
  // The first writer signs in on this browser; the worker's account comes after.
  await page.context().clearCookies();
  await signInThroughPage(page, account);
  await openInbox(page);
  // This capture's saves never reach the server; everything else does.
  await page.route("**/*", (route) =>
    route.request().postData()?.includes("A private thought") ? route.abort() : route.continue(),
  );
  await page.keyboard.type("A private thought");
  await page.keyboard.press("Escape");
  await expect(page.getByText("Not saved yet. Retrying.")).toBeVisible();

  await page.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("hone:capture")))).toEqual([]);

  await page.context().addCookies(workerAccount.cookies.map((cookie) => ({ ...cookie, url: baseURL })));
  await openInbox(page);
  await expect(cards(page)).toHaveCount(0);
  // Long enough for any restore or retry to have run.
  await page.waitForTimeout(3000);
  await expect(page.getByText("A private thought")).toHaveCount(0);
  expect(await notesOf(signedIn.id)).toEqual([]);
});

test("filing a card leaves the pile where it was", async ({ page, signedIn }) => {
  await seedNotes(signedIn.id, [
    { title: "", body: "Older", inInbox: true },
    { title: "", body: "To file", inInbox: true },
  ]);
  await openInbox(page);
  const top = (await pile(page).boundingBox())!.y;

  await cardText(cards(page).first()).click();
  await cards(page).first().getByRole("button", { name: "Idea" }).click();
  await expect(page.getByRole("link", { name: "Open it" })).toBeVisible();
  expect((await pile(page).boundingBox())!.y).toBe(top);
});

test("the sidebar's Inbox count keeps up with the pile at once", async ({ page, signedIn }) => {
  await seedNotes(signedIn.id, [
    { title: "", body: "One", inInbox: true },
    { title: "", body: "Two", inInbox: true },
  ]);
  await openInbox(page);
  const count = page
    .getByRole("navigation", { name: "Sections" })
    .locator("li", { has: page.locator('a[href="/inbox"]') })
    .locator('[data-sidebar="menu-badge"]');
  await expect(count).toHaveText(/^2/);

  await page.keyboard.type("Three");
  await page.keyboard.press("Escape");
  await expect(count).toHaveText(/^3/, { timeout: 500 });

  await cardText(cards(page).nth(1)).fill("");
  await page.keyboard.press("Escape");
  await expect(count).toHaveText(/^2/, { timeout: 500 });

  await cardText(cards(page).first()).click();
  await cards(page).first().getByRole("button", { name: "Idea" }).click();
  await expect(count).toHaveText(/^1/, { timeout: 500 });
});

test("picking up a card keeps every card in its column", async ({ page, signedIn }) => {
  await seedNotes(signedIn.id, [
    { title: "", body: "Oldest", inInbox: true },
    { title: "", body: "Short", inInbox: true },
    { title: "", body: "A tall one.\n\nIt runs on\nand on\nand on\nand on\nand on.", inInbox: true },
    { title: "", body: "Two lines\nof it", inInbox: true },
    { title: "", body: "Three", inInbox: true },
    { title: "", body: "Newest", inInbox: true },
  ]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInbox(page);
  await expect(cards(page)).toHaveCount(6);
  const columns = async () =>
    Promise.all((await cards(page).all()).map(async (card) => Math.round((await card.boundingBox())!.x)));
  const before = await columns();

  for (const n of [0, 1, 2]) {
    await cardText(cards(page).nth(n)).click();
    await expect(cards(page).nth(n).getByRole("group", { name: "File as" })).toBeVisible();
    expect(await columns()).toEqual(before);
  }
});

test("the cursor is back in the words after picking a photo, so what is typed next is kept", async ({
  page,
  signedIn,
}) => {
  void signedIn;
  await openInbox(page);
  await pickPhoto(page);
  await expect(page.getByRole("img", { name: "Image in this capture" })).toHaveCount(1);
  await page.keyboard.type("A sign by the river");
  await expect(capture(page)).toHaveValue("A sign by the river");
});

test("a capture too long to keep says why on its card and stops trying, keeping the words", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  await capture(page).fill(`${"a".repeat(100_000)}b`);
  await expect(page.getByText("Too long to keep as one note. Split it.")).toBeVisible();
  // Long enough for a retry to have shown itself.
  await page.waitForTimeout(3000);
  await expect(page.getByText("Not saved yet. Retrying.")).toHaveCount(0);
  expect(await notesOf(signedIn.id)).toEqual([]);
  const kept = await page.evaluate(() =>
    Object.entries(localStorage)
      .filter(([key]) => key.startsWith("hone:capture:"))
      .map(([, value]) => (JSON.parse(value) as { body: string }).body.length),
  );
  expect(kept).toEqual([100_001]);
});

/**
 * One writer signs out while an image is on its way, and another signs in on
 * the same browser. The upload is kept back for 8 seconds, and with
 * `holdSaves` so is every save.
 */
async function signOutMidUpload(
  page: Page,
  baseURL: string,
  writer: Account,
  next: { cookies: { name: string; value: string }[] },
  holdSaves: boolean,
) {
  // Requests are held 8 seconds, and then given time to land or be refused.
  test.setTimeout(60_000);
  await page.context().clearCookies();
  await page.context().addCookies(await linkCookiesOf(writer, baseURL));
  await openInbox(page);
  await page.route("**/*", async (route) => {
    const request = route.request();
    const isAction = request.method() === "POST" && "next-action" in request.headers();
    const isUpload = request.method() !== "GET" && request.url().includes("/storage/v1/object/");
    if (isUpload || (isAction && holdSaves)) {
      await new Promise((resolve) => setTimeout(resolve, 8000));
    }
    await route.continue().catch(() => undefined);
  });
  await pickPhoto(page);
  await page.keyboard.press("Escape");
  if (!holdSaves) {
    // The capture is made; the file is on its way.
    await expect.poll(async () => (await notesOf(writer.id)).length).toBe(1);
  }

  const started = Date.now();
  await page.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  // Signing out waits a second at most for the image it calls off.
  expect(Date.now() - started).toBeLessThan(3000);

  await page.context().addCookies(next.cookies.map((cookie) => ({ ...cookie, url: baseURL })));
  await openInbox(page);
  // Long enough for everything held back to have gone through or been refused.
  await page.waitForTimeout(9000);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const workspace = await workspaceIdOf(writer.id);
  expect(await imageFilesUnder([workspace])).toEqual([]);
  expect((await adminClient().from("note_images").select("id").eq("workspace_id", workspace)).data).toEqual([]);
  expect(await notesOf(writer.id)).toEqual([]);
}

test("signing out while an image uploads leaves no file and no empty capture, and does not wait for it", async ({
  page,
  baseURL,
  signedIn,
  workerAccount,
  account,
}) => {
  await signOutMidUpload(page, baseURL!, account, workerAccount, false);
  await expect(cards(page)).toHaveCount(0);
  expect(await notesOf(signedIn.id)).toEqual([]);
});

test("signing out while an image and its capture are both held up leaves nothing for either writer", async ({
  page,
  baseURL,
  signedIn,
  workerAccount,
  account,
}) => {
  await signOutMidUpload(page, baseURL!, account, workerAccount, true);
  await expect(cards(page)).toHaveCount(0);
  expect(await notesOf(signedIn.id)).toEqual([]);
});
