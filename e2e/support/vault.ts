import path from "node:path";

import type { Locator, Page } from "@playwright/test";

import { expect } from "./accounts";

// A small Obsidian vault: frontmatter and none, tags in both places, nested
// folders, aliases, a heading link, a Markdown link, an image, a video, a PDF,
// a recording, a HEIC photo, a hidden settings folder and two links to files
// that are not there.
export const sampleVault = path.resolve("e2e/fixtures/vault");

// A vault sorted into the owner's folders: templates, tag files, an inbox with
// a working folder, sources by type, primitives by kind and atomic essays.
export const shelvedVault = path.resolve("e2e/fixtures/shelves");

// Two files as the owner keeps his: the day, a "Tags:" line of links to tag
// files, a heading repeating the file's name, and a closing "Source" section.
export const ownerVault = path.resolve("e2e/fixtures/owner-vault");

// A folder picked one level too high: "Documents" holds a receipt and, at
// Writing/Notes, a two-note vault.
export const aboveAVault = path.resolve("e2e/fixtures/above-a-vault/Documents");

export async function chooseFolder(page: Page, folder = sampleVault) {
  await page.getByLabel("Choose a folder").setInputFiles(folder);
}

/** The value beside a label in a summary list. */
export function row(summary: Locator, label: string) {
  return summary.locator("dt", { hasText: new RegExp(`^${label}$`) }).locator("xpath=following-sibling::dd[1]");
}

export async function importFolder(page: Page, notes: number, folder = sampleVault) {
  await page.goto("/import");
  await chooseFolder(page, folder);
  await page.getByRole("button", { name: `Import ${notes} Markdown files` }).click();
  await expect(page.getByRole("heading", { name: "Import finished" })).toBeVisible();
}

/**
 * Opens a note's details, if they are not open already: they stay as the writer left them, and on a
 * wide window they open with the page. That is settled as the page loads, so the button is pressed
 * until it says they are open and they are there.
 */
export async function openDetails(page: Page) {
  const toggle = page.locator("[data-details-toggle]");
  const details = page.getByRole("complementary", { name: "Details" });
  await expect(async () => {
    if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
    await expect(details).toBeVisible({ timeout: 1000 });
  }).toPass();
  return details;
}
