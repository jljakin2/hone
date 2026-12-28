import type { Locator, Page } from "@playwright/test";

import { adminClient, expect, test } from "./support/accounts";
import { markdownOf } from "./support/editor";
import { imageFilesUnder, onePixelPng } from "./support/images";
import { capture, imagesIn, notesOf, openCapture, openInbox, pickPhoto, rows } from "./support/inbox";
import { workspaceIdOf } from "./support/notes";

// The inbox as a table, with a capture that Add or N opens (decision 0019): no
// save step, any form of thing, and nothing typed or picked lost to a reload,
// leaving the page or the server being slow.

/** An image pasted as the browser pastes it: into whatever has focus at that moment. */
async function pasteImage(page: Page, name: string) {
  const bytes = [...onePixelPng()];
  await page.evaluate(
    ({ bytes, name }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)], name, { type: "image/png" }));
      document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
    },
    { bytes, name },
  );
}

const titleOf = (row: Locator) => row.getByRole("link");
const noteUrl = /\/notes\/[0-9a-f-]{36}$/;

async function dropImage(page: Page, name: string) {
  const bytes = [...onePixelPng()];
  await page.locator("main").evaluate(
    (element, { bytes, name }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)], name, { type: "image/png" }));
      for (const type of ["dragenter", "dragover", "drop"]) {
        element.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
      }
    },
    { bytes, name },
  );
}

test("A2 Add opens a multi-line capture with the cursor in it and no save step, and what was typed is stored, is the top row, and survives a reload, leaving the page and an N straight after a close by mouse", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  await page.getByRole("main").getByRole("button", { name: "New capture", exact: true }).first().click();
  await expect(capture(page)).toBeFocused();
  // Multi-line: the textarea it opens as, or the editor that takes its place.
  expect(await capture(page).evaluate((element) => element.tagName === "TEXTAREA" || element.ariaMultiLine === "true")).toBe(true);
  await expect(page.getByRole("dialog").getByRole("button", { name: /^(save|add|add to inbox|create|done|submit)$/i })).toHaveCount(0);

  await page.keyboard.type("A loose thought");
  // Kept within a second of the last key, with nothing pressed to save it and the capture still open.
  await expect
    .poll(async () => (await notesOf(signedIn.id)).map((note) => note.body), { timeout: 1500 })
    .toEqual(["A loose thought"]);
  await page.keyboard.press("Escape");
  await expect(titleOf(rows(page).first())).toHaveText("A loose thought");

  await openCapture(page);
  await page.keyboard.type("The bridge hums at night");
  await page.keyboard.press("Enter");
  await page.keyboard.type("like a held note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("and I keep thinking about it");

  // Reloaded straight away, before any pause in the typing.
  await page.reload();
  await expect(titleOf(rows(page).first())).toHaveText("The bridge hums at night");
  await expect(capture(page)).toHaveCount(0);

  // And when the writer leaves the page mid-thought.
  await openCapture(page);
  await page.keyboard.type("Half a thought");
  await page.goto("/");
  await page.goBack();
  await expect(titleOf(rows(page).first())).toHaveText("Half a thought");
  await expect
    .poll(async () => (await notesOf(signedIn.id)).map((note) => note.body))
    .toEqual(["Half a thought", "The bridge hums at night\nlike a held note\nand I keep thinking about it", "A loose thought"]);
  await expect(rows(page)).toHaveCount(3);

  // Closed by the mouse, and N pressed while the capture is still leaving: every key lands in the next one.
  const viewport = page.viewportSize()!;
  for (const way of ["the close button", "a click outside"]) {
    await openCapture(page);
    await page.keyboard.type(`Closed by ${way}`);
    if (way === "the close button") {
      const close = (await page.getByRole("dialog").getByRole("button", { name: "Close" }).boundingBox())!;
      await page.mouse.click(close.x + close.width / 2, close.y + close.height / 2, { delay: 50 });
    } else {
      await page.mouse.click(viewport.width - 40, viewport.height - 40, { delay: 50 });
    }
    await page.waitForTimeout(75);
    await page.keyboard.type(`nThen after ${way}`);
    await expect.poll(() => markdownOf(capture(page))).toBe(`Then after ${way}`);
    await expect(capture(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(titleOf(rows(page).first())).toHaveText(`Then after ${way}`);
  }
  await expect
    .poll(async () => (await notesOf(signedIn.id)).map((note) => note.body).slice(0, 4))
    .toEqual([
      "Then after a click outside",
      "Closed by a click outside",
      "Then after the close button",
      "Closed by the close button",
    ]);
});

test("A3 words, a link and pasted, picked and dropped images go in one capture, its row is marked, and the images are stored and show after a reload", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  await openCapture(page);
  await page.keyboard.type("Seen on the walk https://example.com/hone-e2e/walk");

  await expect(capture(page)).toBeFocused();
  await pasteImage(page, "pasted.png");
  await pickPhoto(page);
  await expect(imagesIn(page.getByRole("dialog"))).toHaveCount(2);
  await page.keyboard.press("Escape");

  const row = rows(page).first();
  await expect(titleOf(row)).toHaveText("Seen on the walk https://example.com/hone-e2e/walk");
  await expect(row.getByText("1 link, 2 images", { exact: true })).toBeAttached();

  // Dropped anywhere on the page with the capture closed, an image is a row of its own.
  await dropImage(page, "dropped.png");
  await expect(rows(page)).toHaveCount(2);
  await expect(titleOf(rows(page).first())).toHaveText("Image");
  await expect(rows(page).first().getByText("1 image", { exact: true })).toBeAttached();

  const workspace = await workspaceIdOf(signedIn.id);
  await expect.poll(async () => (await imageFilesUnder([workspace])).length).toBe(3);
  // Each image is kept once its file is stored and its place in the capture recorded.
  await expect
    .poll(async () => (await adminClient().from("note_images").select("id").eq("workspace_id", workspace)).data?.length)
    .toBe(3);
  await page.reload();
  await expect(rows(page).nth(1).getByText("1 link, 2 images", { exact: true })).toBeAttached();

  // Opened, the capture shows its images, read back from where they are stored.
  await titleOf(rows(page).nth(1)).click();
  await expect(page).toHaveURL(noteUrl);
  await expect(imagesIn(page)).toHaveCount(2);
  await expect(imagesIn(page).first()).toHaveJSProperty("naturalWidth", 1);
});

test("A4 an image picked just before a reload comes back in its row, recorded, with no stray file", async ({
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
  await expect(imagesIn(page.getByRole("dialog"))).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.reload();

  await expect(rows(page).first().getByText("1 image", { exact: true })).toBeAttached();
  const workspace = await workspaceIdOf(signedIn.id);
  const recorded = async () =>
    (await adminClient().from("note_images").select("id").eq("workspace_id", workspace)).data?.length;
  await expect.poll(recorded, { timeout: 15_000 }).toBe(1);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first().getByText("1 image", { exact: true })).toBeAttached();
  expect(await notesOf(signedIn.id)).toHaveLength(1);
  expect(await imageFilesUnder([workspace])).toHaveLength(1);
});
