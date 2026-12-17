import type { Locator, Page } from "@playwright/test";

import { adminClient, expect } from "./accounts";
import { onePixelPng } from "./images";
import { workspaceIdOf } from "./notes";

// The inbox's parts, as a writer finds them.
export const capture = (page: Page) => page.getByRole("textbox", { name: "New capture" });
const pile = (page: Page) => page.getByRole("list", { name: "Captures" });
// The pile's own items, not the list of links inside a card.
export const cards = (page: Page) => pile(page).locator(":scope > li");
export const cardText = (card: Locator) => card.getByRole("textbox", { name: "Capture", exact: true });

/** The photo button, as a phone's camera or a computer's file picker answers it. */
export async function pickPhoto(page: Page) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a photo" }).click();
  await (await chooser).setFiles({ name: "photo.png", mimeType: "image/png", buffer: onePixelPng() });
}

/** The inbox, once the cursor is in the empty space: the moment a writer starts typing. */
export async function openInbox(page: Page) {
  await page.goto("/inbox");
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
