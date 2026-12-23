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
