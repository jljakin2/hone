import type { Locator } from "@playwright/test";

import { adminClient, expect, test } from "./support/accounts";
import { imageFilesUnder, onePixelPng } from "./support/images";
import { capture, cards, cardText, notesOf, openInbox, pickPhoto } from "./support/inbox";
import { workspaceIdOf } from "./support/notes";

// The inbox as a pile (decision 0015): no save step, no form, any form of thing.
// What a writer types or picks survives reloads and leaving the page.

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

test("A2 landing on Inbox puts the cursor in a multi-line capture with no save step, and what was typed is stored and survives a reload", async ({
  page,
  signedIn,
}) => {
  await openInbox(page);
  expect(await capture(page).evaluate((element) => element.tagName)).toBe("TEXTAREA");
  await expect(page.getByRole("main").getByRole("button", { name: /^(save|add|add to inbox|done|submit)$/i })).toHaveCount(0);

  await page.keyboard.type("A loose thought");
  // Kept within a second of the last key, with nothing pressed to save it.
  await expect
    .poll(async () => (await notesOf(signedIn.id)).map((note) => note.body), { timeout: 1500 })
    .toEqual(["A loose thought"]);
  await page.keyboard.press("Escape");

  await capture(page).click();
  await page.keyboard.type("The bridge hums at night");
  await page.keyboard.press("Enter");
  await page.keyboard.type("like a held note");
  await page.keyboard.press("Enter");
  await page.keyboard.type("and I keep thinking about it");

  // Reloaded straight away, before any pause in the typing.
  await page.reload();
  await expect(cardText(cards(page).first())).toHaveValue("The bridge hums at night\nlike a held note\nand I keep thinking about it");
  await expect(capture(page)).toHaveValue("");

  // And when the writer walks away mid-thought.
  await capture(page).pressSequentially("Half a thought");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(cardText(cards(page).first())).toHaveValue("Half a thought");
  await expect
    .poll(async () => (await notesOf(signedIn.id)).map((note) => note.body))
    .toEqual(["Half a thought", "The bridge hums at night\nlike a held note\nand I keep thinking about it", "A loose thought"]);
});

test("A3 pasted, dropped and picked images become image cards, with words and a link in the same capture", async ({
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

test("A4 an image picked just before a reload comes back in its card, recorded, with no stray file", async ({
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
