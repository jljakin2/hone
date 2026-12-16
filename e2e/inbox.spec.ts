import type { Locator, Page } from "@playwright/test";

import { adminClient, expect, linkCookiesOf, signInThroughPage, test, type Account } from "./support/accounts";
import { imageFilesUnder, onePixelPng } from "./support/images";
import { seedNotes, workspaceIdOf } from "./support/notes";

// The inbox as a table (decision 0019): one row per capture, newest first, and
// an Add button or N that opens the free-form capture. No save step, no form.

const capture = (page: Page) => page.getByRole("textbox", { name: "New capture" });
const table = (page: Page) => page.getByRole("table", { name: "Inbox" });
const rows = (page: Page) => table(page).locator("tbody > tr[data-row]");
const addButton = (page: Page) => page.getByRole("main").getByRole("button", { name: "Add", exact: true });
/** The capture on an item's own page, where it is worked on and filed. */
const itemText = (page: Page) => page.getByRole("textbox", { name: "Capture", exact: true });

/** The photo button, as a phone's camera or a computer's file picker answers it. */
async function pickPhoto(page: Page) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a photo" }).click();
  await (await chooser).setFiles({ name: "photo.png", mimeType: "image/png", buffer: onePixelPng() });
}

async function openInbox(page: Page) {
  await page.goto("/inbox");
  await expect(table(page)).toBeVisible();
}

/** Add, and the cursor is in the capture: the moment a writer starts typing. */
async function openCapture(page: Page) {
  await addButton(page).click();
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

/**
 * Starts a stopwatch at the next key or click the page receives, and stops it
 * the first moment `until` holds, checked on every change to the page and
 * every frame. Read it with `readStopwatch`.
 */
async function startStopwatch(page: Page, until: "capture focused" | "row" | "opening" | "filed", text = "") {
  await page.evaluate(
    ({ until, text }) => {
      const w = window as unknown as { stopwatch?: { start?: number; end?: number } };
      const watch: { start?: number; end?: number } = {};
      w.stopwatch = watch;
      const begin = () => (watch.start ??= performance.now());
      addEventListener("keydown", begin, { capture: true, once: true });
      addEventListener("pointerdown", begin, { capture: true, once: true });
      const holds = () => {
        if (until === "capture focused") return document.activeElement?.id === "capture";
        if (until === "opening") return Boolean(document.querySelector('tr[data-row][aria-busy="true"]'));
        if (until === "row")
          return [...document.querySelectorAll('table[aria-label="Inbox"] tbody > tr[data-row]')][0]?.textContent?.includes(
            text,
          );
        return [...document.querySelectorAll('[role="status"]')].some((status) => status.textContent?.includes(text));
      };
      const check = () => {
        if (watch.start === undefined || watch.end !== undefined) return;
        if (holds()) watch.end = performance.now();
      };
      new MutationObserver(check).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
      document.addEventListener("focusin", check);
      const frame = () => {
        check();
        if (watch.end === undefined) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
    { until, text },
  );
}

async function readStopwatch(page: Page): Promise<number> {
  await page.waitForFunction(() => (window as unknown as { stopwatch: { end?: number } }).stopwatch.end !== undefined);
  return page.evaluate(() => {
    const { start, end } = (window as unknown as { stopwatch: { start: number; end: number } }).stopwatch;
    return end - start;
  });
}

test("Add opens a growing multi-line capture with the cursor in it, and what was typed survives a reload", async ({
  page,
  signedIn,
}) => {
  void signedIn;
  await openInbox(page);
  // Landing on the inbox shows the table, not the capture.
  await expect(capture(page)).toHaveCount(0);
  await openCapture(page);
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
  await expect(rows(page).first()).toContainText("The bridge hums at night");
  await expect(rows(page).first()).not.toContainText("like a held note");
  await expect(capture(page)).toHaveCount(0);
  await rows(page).first().getByRole("link").click();
  await expect(itemText(page)).toHaveValue(
    "The bridge hums at night\nlike a held note\nand I keep thinking about it\non the way home\npast the river\nunder the lights",
  );

  // And when the writer walks away mid-thought.
  await openInbox(page);
  await openCapture(page);
  await capture(page).pressSequentially("Half a thought");
  await page.goto("/");
  await page.goBack();
  await expect(rows(page).first()).toContainText("Half a thought");
});

test("pressing N on any page and New note both open the capture where the writer is, never a form", async ({
  page,
  signedIn,
}) => {
  await page.goto("/notecards");
  await page.locator("body").press("n");
  await expect(capture(page)).toBeFocused();
  await expect(page).toHaveURL("/notecards");
  await page.keyboard.type("Caught on Notecards");
  await page.keyboard.press("Escape");
  await expect(capture(page)).toHaveCount(0);
  // The inbox counts it at once.
  const inboxLink = page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /^Inbox/ });
  await expect(inboxLink).toContainText("1");

  await page.goto("/essays");
  await page.getByRole("link", { name: "New note" }).click();
  await expect(capture(page)).toBeFocused();
  await expect(page).toHaveURL("/essays");
  await page.keyboard.press("Escape");

  // On the inbox: N opens it again, empty.
  await openInbox(page);
  await expect(rows(page).first()).toContainText("Caught on Notecards");
  await page.keyboard.press("n");
  await expect(capture(page)).toBeFocused();
  await expect(capture(page)).toHaveValue("");

  // N while typing is just a letter.
  await page.keyboard.type("nnn");
  await expect(capture(page)).toHaveValue("nnn");

  await page.goto("/notes/new");
  await expect(page).toHaveURL("/inbox");
  await expect(capture(page)).toBeFocused();
  expect((await notesOf(signedIn.id)).map((note) => note.body)).toContain("Caught on Notecards");
});

test("there is no save step: type, close, and it is the top row; closing with nothing in it makes nothing", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  await openCapture(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /^(save|add|add to inbox|done|submit)$/i })).toHaveCount(0);

  await page.keyboard.type("A loose thought");
  // Kept within a second of the last key, with nothing pressed to save it.
  await expect
    .poll(async () => (await notesOf(signedIn.id)).map((note) => note.body), { timeout: 1500 })
    .toEqual(["A loose thought"]);

  // Escape ends it: the capture closes and it is the top row.
  await page.keyboard.press("Escape");
  await expect(capture(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("A loose thought");

  // Cmd or Ctrl and Enter ends it too.
  await openCapture(page);
  await page.keyboard.type("Another one");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(capture(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0)).toContainText("Another one");
  await expect(rows(page).nth(1)).toContainText("A loose thought");

  // So does a click outside it.
  await openCapture(page);
  await page.keyboard.type("A third");
  await page.mouse.click(5, 5);
  await expect(capture(page)).toHaveCount(0);
  await expect(rows(page).nth(0)).toContainText("A third");
  await expect.poll(async () => (await notesOf(signedIn.id)).map((note) => note.body)).toContain("A third");

  // Opened and closed with nothing in it: no row, and nothing sent.
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") sent.push(request.url());
  });
  await openCapture(page);
  await page.keyboard.press("Escape");
  await openCapture(page);
  await page.mouse.click(5, 5);
  await expect(capture(page)).toHaveCount(0);
  await page.waitForTimeout(1000);
  await expect(rows(page)).toHaveCount(3);
  expect(sent).toEqual([]);
  expect(await notesOf(signedIn.id)).toHaveLength(3);
});

test("a pasted link marks its row, and the item shows the page's title and site", async ({ page, signedIn }) => {
  const url = "https://example.com/hone-e2e/reading-slowly";
  // The server reads the page once; here the reading is already done, so the
  // test does not depend on the open web.
  const seeded = await adminClient()
    .from("link_previews")
    .insert({ workspace_id: await workspaceIdOf(signedIn.id), url, title: "Reading slowly", site_name: "Example Reading" });
  if (seeded.error) throw seeded.error;

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await openInbox(page);
  await openCapture(page);
  await page.evaluate((text) => navigator.clipboard.writeText(text), url);
  await page.keyboard.press("ControlOrMeta+V");
  // The link shows in the capture as it is pasted.
  await expect(page.getByRole("dialog").getByRole("link", { name: /Reading slowly|example\.com/ })).toBeVisible();
  await page.keyboard.press("Escape");

  const row = rows(page).first();
  await expect(row.getByText("Has a link")).toBeAttached();
  await expect(row.getByText(/Has (an|\d+) images?/)).toHaveCount(0);
  await row.getByRole("link").click();
  const link = page.getByRole("link", { name: /Reading slowly/ });
  await expect(link).toBeVisible();
  await expect(link).toContainText("Example Reading");
  await expect(link).toHaveAttribute("href", url);
});

test("words, a link and pasted, picked and dropped images all go in one capture, and a drop with it closed is a row of its own", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  await openCapture(page);
  await page.keyboard.type("Seen on the walk https://example.com/hone-e2e/walk");

  await pasteImage(capture(page), "pasted.png");
  await pickPhoto(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("img", { name: "Image in this capture" })).toHaveCount(2);
  await expect(dialog.getByRole("link", { name: /example\.com/ })).toBeVisible();

  // A third dropped on the capture joins it.
  const bytes = [...onePixelPng()];
  await capture(page).evaluate((element, bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], "dropped-in.png", { type: "image/png" }));
    for (const type of ["dragenter", "dragover", "drop"]) {
      element.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }
  }, bytes);
  await expect(dialog.getByRole("img", { name: "Image in this capture" })).toHaveCount(3);
  await page.keyboard.press("Escape");

  const row = rows(page).first();
  await expect(row).toContainText("Seen on the walk");
  await expect(row.getByText("Has a link")).toBeAttached();
  await expect(row.getByText("Has 3 images")).toBeAttached();

  // Dropped anywhere on the page with the capture closed, an image is a row of its own.
  await page.locator("main").evaluate((element, bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], "dropped.png", { type: "image/png" }));
    for (const type of ["dragenter", "dragover", "drop"]) {
      element.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }
  }, bytes);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first().getByText("Has an image")).toBeAttached();

  const workspace = await workspaceIdOf(signedIn.id);
  await expect.poll(async () => (await imageFilesUnder([workspace])).length).toBe(4);
  // Each image is kept once its file is stored and its place in the capture recorded.
  await expect
    .poll(async () => (await adminClient().from("note_images").select("id").eq("workspace_id", workspace)).data?.length)
    .toBe(4);
  await page.reload();
  await expect(rows(page).nth(1).getByText("Has 3 images")).toBeAttached();
  await rows(page).nth(1).getByRole("link").click();
  await expect(page.getByRole("img", { name: "Image in this capture" })).toHaveCount(3);
  await expect(page.getByRole("img", { name: "Image in this capture" }).first()).toHaveJSProperty("naturalWidth", 1);
});

test("the inbox is an organized table, newest first: a title or first line, marks and when it was added, and no cards", async ({
  page,
  signedIn,
}) => {
  await seedNotes(signedIn.id, [
    { title: "", body: "Oldest, a short line", inInbox: true },
    { title: "Heard on the train", body: "Someone said a deadline is a promise.", inInbox: true },
    { title: "", body: "See https://example.com/hone-e2e/table", inInbox: true },
    { title: "", body: "A longer thought that runs on.\n\nIt has a second paragraph.", inInbox: true },
    { title: "", body: "Newest", inInbox: true },
    { title: "Filed already", kind: "idea", body: "Not in the inbox" },
  ]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInbox(page);

  await expect(rows(page)).toHaveCount(5);
  await expect(table(page).getByRole("columnheader")).toHaveText(["Capture", "Marks", "Added"]);
  await expect(rows(page).nth(0).getByRole("link")).toHaveText("Newest");
  await expect(rows(page).nth(1).getByRole("link")).toHaveText("A longer thought that runs on.");
  await expect(rows(page).nth(2).getByText("Has a link")).toBeAttached();
  await expect(rows(page).nth(3).getByRole("link")).toHaveText("Heard on the train");
  await expect(rows(page).nth(4).getByRole("link")).toHaveText("Oldest, a short line");
  await expect(table(page)).not.toContainText(/Filed already|Idea|Untitled/);
  for (const row of await rows(page).all()) {
    await expect(row.locator("time")).toHaveAttribute("datetime", /^\d{4}-\d\d-\d\dT/);
    await expect(row.locator("time")).toHaveText(/^\d\d:\d\d$/);
  }

  // Rows, not cards: one height, one left edge, and nothing in the inbox that is a card.
  const boxes = await Promise.all((await rows(page).all()).map(async (row) => (await row.boundingBox())!));
  for (const box of boxes) {
    expect(Math.abs(box.height - boxes[0].height)).toBeLessThan(1);
    expect(box.x).toBe(boxes[0].x);
  }
  for (let n = 1; n < boxes.length; n++) expect(boxes[n].y).toBeGreaterThan(boxes[n - 1].y);
  await expect(page.getByRole("main").locator("[data-capture]")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
});

test("on a phone the rows read as a list, nothing scrolls sideways, and the capture sits under the thumb", async ({
  page,
  signedIn,
}) => {
  const [, , lastYear] = await seedNotes(signedIn.id, [
    { title: "", body: "Already here, with a first line long enough to run well past the edge of a phone", inInbox: true },
    { title: "", body: "https://example.com/hone-e2e/a-very-long-address-that-would-push-a-table-sideways", inInbox: true },
    { title: "", body: "From last year", inInbox: true },
  ]);
  // The longest date there is: a day in December of the year before.
  const year = new Date().getFullYear() - 1;
  await adminClient().from("notes").update({ created_at: `${year}-12-28T12:00:00Z` }).eq("id", lastYear);
  for (const width of [412, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await openInbox(page);

    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).last().locator("time")).toHaveText(`Dec ${year}`, { useInnerText: true });
    for (const row of await rows(page).all()) {
      const box = (await row.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      const date = (await row.locator("time").boundingBox())!;
      expect(date.x + date.width).toBeLessThanOrEqual(width);
      expect(date.y).toBeGreaterThanOrEqual(box.y);
      expect(date.y + date.height).toBeLessThanOrEqual(box.y + box.height);
      // The whole date, not cut short by its column.
      const cell = row.locator("td").last();
      expect(await cell.evaluate((td) => td.scrollWidth <= td.clientWidth)).toBe(true);
      const shown = await row.locator("time").evaluate((time) => {
        const range = document.createRange();
        range.selectNodeContents(time);
        const cell = time.closest("td")!.getBoundingClientRect();
        return [...range.getClientRects()].every((rect) => rect.width === 0 || (rect.left >= cell.left && rect.right <= cell.right));
      });
      expect(shown).toBe(true);
    }
  }
  // A list: no header row in sight.
  expect((await table(page).locator("thead").boundingBox())?.height ?? 0).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await openCapture(page);
  const field = (await capture(page).boundingBox())!;
  const photo = (await page.getByRole("button", { name: "Add a photo" }).boundingBox())!;
  const sheet = (await page.getByRole("dialog").boundingBox())!;
  expect(sheet.y + sheet.height).toBeGreaterThan(844 - 2);
  expect(field.y + field.height).toBeGreaterThan(844 - 120);
  expect(photo.y + photo.height).toBeGreaterThan(844 - 120);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("clicking a row or pressing Enter on it opens the item, where it is worked on and filed with a kind", async ({
  page,
  signedIn,
}) => {
  const [older, newer] = await seedNotes(signedIn.id, [
    { title: "", body: "Paper is slower\nso I think more", inInbox: true },
    { title: "", body: "Newer", inInbox: true },
  ]);
  await openInbox(page);

  // Anywhere on the row, not only its words: here, on when it was added.
  const row = rows(page).nth(0);
  const width = (await row.boundingBox())!.width;
  await row.click({ position: { x: width - 8, y: 8 } });
  await expect(page).toHaveURL(`/notes/${newer}`);
  await page.goBack();

  await rows(page).nth(1).getByRole("link").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/notes/${older}`);

  await itemText(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" on paper");
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveAttribute("placeholder", "Paper is slower");
  await page.getByRole("group", { name: "File as" }).getByRole("button", { name: "Idea" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Filed to Notes" })).toBeVisible();
  await expect
    .poll(async () => (await notesOf(signedIn.id)).find((note) => note.id === older))
    .toMatchObject({ title: "Paper is slower", kind: "idea", in_inbox: false, body: "Paper is slower\nso I think more on paper" });

  await openInbox(page);
  await expect(rows(page)).toHaveCount(1);
  await page.goto("/notecards");
  await expect(page.getByRole("link", { name: /Paper is slower/ })).toBeVisible();
});

test("a capture with only an image asks for a title when filed, in place, and Enter files it", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  await openCapture(page);
  await pickPhoto(page);
  await expect(page.getByRole("img", { name: "Image in this capture" })).toHaveCount(1);
  await page.keyboard.press("Escape");

  // A row with no words is named by what it holds, never by a title Hone made up.
  await expect(rows(page).first().getByRole("link")).toHaveText("Image");
  await expect(rows(page).first().getByText("Has an image")).toBeAttached();
  await rows(page).first().getByRole("link").click();
  await page.getByRole("img", { name: "Image in this capture" }).click();
  await page.getByRole("group", { name: "File as" }).getByRole("button", { name: "Quote" }).click();
  const title = page.getByRole("textbox", { name: "Title" });
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute("aria-invalid", "true");

  await title.fill("A sign by the river");
  await title.press("Enter");
  await expect
    .poll(async () => (await notesOf(signedIn.id))[0])
    .toMatchObject({ title: "A sign by the river", kind: "quote", in_inbox: false });
});

test("nothing waits on the server: with every save held back a second, N anywhere, a new row, an image, opening a row and filing all show within 100ms", async ({
  page,
  signedIn,
}) => {
  await page.goto("/notecards");
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
  // Every server action and upload is held back a second on purpose.
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "GET") await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue().catch(() => undefined);
  });

  // N on another page: the capture, open where the writer is, with the cursor in it.
  await startStopwatch(page, "capture focused");
  await page.keyboard.press("n");
  expect(await readStopwatch(page)).toBeLessThan(100);
  await expect(page).toHaveURL("/notecards");
  await page.keyboard.type("Away thought");
  await page.keyboard.press("Escape");
  await expect(capture(page)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /^Inbox/ }).click();
  await expect(rows(page).first()).toContainText("Away thought");

  // N on the inbox opens it in place just as fast.
  await startStopwatch(page, "capture focused");
  await page.keyboard.press("n");
  expect(await readStopwatch(page)).toBeLessThan(100);

  // A pasted image shows in the capture at once, from the writer's own file.
  const bytes = [...onePixelPng()];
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

  // Typing, then closing: the row is at the top of the table at once.
  await page.keyboard.type("Quick thought");
  await startStopwatch(page, "row", "Quick thought");
  await page.keyboard.press("Escape");
  expect(await readStopwatch(page)).toBeLessThan(100);

  // Opening the row before its save has landed shows at once that it is opening.
  await startStopwatch(page, "opening");
  await rows(page).first().getByRole("link").click();
  expect(await readStopwatch(page)).toBeLessThan(100);

  // Filing on the item's own page shows at once.
  await itemText(page).click();
  await startStopwatch(page, "filed", "Filed to Notes");
  await page.getByRole("group", { name: "File as" }).getByRole("button", { name: "Idea" }).click();
  expect(await readStopwatch(page)).toBeLessThan(100);

  // And the server catches up behind.
  await expect
    .poll(async () => (await notesOf(signedIn.id)).find((note) => note.body === "Quick thought")?.in_inbox, { timeout: 10_000 })
    .toBe(false);
  expect((await notesOf(signedIn.id)).find((note) => note.body === "Away thought")?.in_inbox).toBe(true);
  const workspace = await workspaceIdOf(signedIn.id);
  await expect.poll(async () => (await imageFilesUnder([workspace])).length, { timeout: 10_000 }).toBe(1);
  await page.unrouteAll({ behavior: "wait" });
});

/** Every thought typed after N, whatever the moment, reaches the server whole. */
async function catchInQuickSuccession(page: Page, thoughts: string[], gaps: number[], delay: number) {
  for (const [n, thought] of thoughts.entries()) {
    await page.keyboard.press("n");
    await page.keyboard.type(thought, { delay });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(gaps[n]);
  }
}

test("nothing typed after N is lost, however soon after the last capture closed it comes", async ({ page, signedIn }) => {
  test.setTimeout(60_000);
  const gaps = [0, 50, 100, 150, 200, 300];
  await openInbox(page);
  const typedFast = gaps.map((gap) => `Fast after ${gap}ms`);
  await catchInQuickSuccession(page, typedFast, gaps, 0);
  // At a writer's pace, and on another page.
  await page.goto("/notecards");
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
  const typedSteady = gaps.map((gap) => `Steady after ${gap}ms`);
  await catchInQuickSuccession(page, typedSteady, gaps, 60);

  await expect
    .poll(async () => (await notesOf(signedIn.id)).map((note) => note.body).sort(), { timeout: 15_000 })
    .toEqual([...typedFast, ...typedSteady].sort());
});

test("a new row lands at the top with no animation, and the rows below only move down", async ({ page, signedIn }) => {
  await seedNotes(signedIn.id, [
    { title: "", body: "Older", inInbox: true },
    { title: "", body: "Old", inInbox: true },
  ]);
  await openInbox(page);
  await expect(rows(page)).toHaveCount(2);
  const tops = async () => Promise.all((await rows(page).all()).map(async (row) => (await row.boundingBox())!.y));
  const [first, second] = await tops();

  await openCapture(page);
  await page.keyboard.type("Fresh");
  await page.keyboard.press("Escape");
  await expect(rows(page)).toHaveCount(3);
  const after = await tops();
  expect(after[0]).toBe(first);
  expect(after[1]).toBe(second);
  expect(after[2] - after[1]).toBe(second - first);
  expect(await rows(page).first().evaluate((row) => row.getAnimations({ subtree: true }).length)).toBe(0);
});

test("an image picked just before a reload comes back in its row, recorded, with no stray file", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  await openCapture(page);
  // Every save is held back, so the reload comes before any of it lands.
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "GET") await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue().catch(() => undefined);
  });
  await pickPhoto(page);
  await expect(page.getByRole("img", { name: "Image in this capture" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.reload();

  await expect(rows(page).first().getByText("Has an image")).toBeAttached();
  const workspace = await workspaceIdOf(signedIn.id);
  const recorded = async () =>
    (await adminClient().from("note_images").select("id").eq("workspace_id", workspace)).data?.length;
  await expect.poll(recorded, { timeout: 15_000 }).toBe(1);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first().getByText("Has an image")).toBeAttached();
  expect(await notesOf(signedIn.id)).toHaveLength(1);
  expect(await imageFilesUnder([workspace])).toHaveLength(1);
});

test("a click outside while an image is still uploading closes the capture and keeps the image", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  await openCapture(page);
  // The upload is held back three seconds, so the click comes while it is on its way.
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "GET" && route.request().url().includes("/storage/v1/object/")) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    await route.continue().catch(() => undefined);
  });
  await pickPhoto(page);
  await expect(page.getByRole("img", { name: "Image in this capture" })).toHaveCount(1);
  await page.mouse.click(5, 5);
  await expect(capture(page)).toHaveCount(0);
  await expect(rows(page).first().getByText("Has an image")).toBeAttached();

  const workspace = await workspaceIdOf(signedIn.id);
  await expect
    .poll(async () => (await adminClient().from("note_images").select("id").eq("workspace_id", workspace)).data?.length, {
      timeout: 15_000,
    })
    .toBe(1);
  await page.unrouteAll({ behavior: "wait" });
  expect(await imageFilesUnder([workspace])).toHaveLength(1);
  await page.reload();
  await expect(rows(page).first().getByText("Has an image")).toBeAttached();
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
  await openCapture(page);
  await page.keyboard.type("A private thought");
  await page.keyboard.press("Escape");
  await expect(rows(page).first().getByText("Not saved yet. Retrying.")).toBeVisible();

  await page.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("hone:capture")))).toEqual([]);

  await page.context().addCookies(workerAccount.cookies.map((cookie) => ({ ...cookie, url: baseURL })));
  await openInbox(page);
  await expect(rows(page)).toHaveCount(0);
  // Long enough for any restore or retry to have run.
  await page.waitForTimeout(3000);
  await expect(page.getByText("A private thought")).toHaveCount(0);
  expect(await notesOf(signedIn.id)).toEqual([]);
});

test("the empty inbox is a quiet table state with Add and the N hint, not an illustration", async ({ page, signedIn }) => {
  void signedIn;
  await openInbox(page);
  await expect(rows(page)).toHaveCount(0);
  const empty = table(page).locator("tbody > tr");
  await expect(empty).toHaveCount(1);
  await expect(empty).toContainText("Nothing in the inbox.");
  await expect(empty.locator("kbd")).toHaveText("N");
  await expect(addButton(page)).toBeVisible();
  await expect(table(page).locator("svg, img")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("img")).toHaveCount(0);
});

test("the sidebar's Inbox count keeps up with the table at once", async ({ page, signedIn }) => {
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

  await openCapture(page);
  await page.keyboard.type("Three");
  await page.keyboard.press("Escape");
  await expect(count).toHaveText(/^3/, { timeout: 500 });

  // Filed from its own page, it leaves the count.
  await rows(page).nth(1).getByRole("link").click();
  await itemText(page).click();
  await page.getByRole("group", { name: "File as" }).getByRole("button", { name: "Idea" }).click();
  await expect(count).toHaveText(/^2/);
});

test("the cursor is back in the words after picking a photo, so what is typed next is kept", async ({
  page,
  signedIn,
}) => {
  void signedIn;
  await openInbox(page);
  await openCapture(page);
  await pickPhoto(page);
  await expect(page.getByRole("img", { name: "Image in this capture" })).toHaveCount(1);
  await page.keyboard.type("A sign by the river");
  await expect(capture(page)).toHaveValue("A sign by the river");
});

test("a capture too long to keep says why and stops trying, keeping the words", async ({ page, signedIn }) => {
  await openInbox(page);
  await openCapture(page);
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
  await openCapture(page);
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
  await expect(rows(page)).toHaveCount(0);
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
  await expect(rows(page)).toHaveCount(0);
  expect(await notesOf(signedIn.id)).toEqual([]);
});
