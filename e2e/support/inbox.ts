import type { Locator, Page } from "@playwright/test";

import { adminClient, expect } from "./accounts";
import { onePixelPng } from "./images";
import { workspaceIdOf } from "./notes";

// The inbox's parts, as a writer finds them.
export const capture = (page: Page) => page.getByRole("textbox", { name: "New capture" });
const inboxTable = (page: Page) => page.getByRole("table", { name: "Inbox" });
/** The table's captures, newest first, without its placeholder or empty rows. */
export const rows = (page: Page) => inboxTable(page).locator("tbody > tr[data-row]");
export const imagesIn = (scope: Locator | Page) => scope.getByRole("img", { name: "Image in this capture" });

/** The photo button, as a phone's camera or a computer's file picker answers it. */
export async function pickPhoto(page: Page) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a photo" }).click();
  await (await chooser).setFiles({ name: "photo.png", mimeType: "image/png", buffer: onePixelPng() });
}

/** The inbox, once its captures have arrived: a row, or the empty one, in place of the placeholders. */
export async function openInbox(page: Page) {
  await page.goto("/inbox");
  await expect(inboxTable(page).locator("tbody > tr:not([aria-hidden])").first()).toBeVisible();
}

/** N, and the capture is open with the cursor in it: the moment a writer starts typing. */
export async function openCapture(page: Page) {
  await page.keyboard.press("n");
  await expect(capture(page)).toBeFocused();
}

/** A workspace's notes as stored, newest first. */
export async function notesOf(accountId: string) {
  const { data, error } = await adminClient()
    .from("notes")
    .select("id, title, body, kind, in_inbox, created_at")
    .eq("workspace_id", await workspaceIdOf(accountId))
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
