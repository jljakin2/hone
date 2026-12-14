import type { Page } from "@playwright/test";

import { expect, signedInTest as test } from "./support/accounts";

const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

const firstNote = "Writing shows me what I actually think";
const thirdNote = "A note is a letter to a later self";

async function expectListAndOpenNote(page: Page) {
  await expect(page.getByRole("list", { name: "Notecards" })).toBeVisible();
  await expect(page.getByRole("article").getByRole("heading", { level: 1 })).toHaveText(
    firstNote,
  );
}

async function expectPhoneListThenNote(page: Page) {
  await expect(page.getByRole("list", { name: "Notecards" })).toBeVisible();
  await expect(page.getByRole("article")).toBeHidden();

  await page.getByRole("button", { name: thirdNote }).click();
  await expect(page.getByRole("article").getByRole("heading", { level: 1 })).toHaveText(
    thirdNote,
  );
  await expect(page.getByRole("list", { name: "Notecards" })).toBeHidden();

  await page.getByRole("button", { name: "Back to Notecards" }).click();
  await expect(page.getByRole("list", { name: "Notecards" })).toBeVisible();
}

async function expectNoSideways(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

test.describe("shell option A at desktop width", () => {
  test.use({ viewport: desktop });

  test("shows the sidebar with workspace, sections, search, new note and members beside the list and open note", async ({
    page,
  }) => {
    await page.goto("/shell/a");
    const sidebar = page.getByTestId("shell-a-sidebar");

    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByText("Sample workspace")).toBeVisible();
    await expect(sidebar.getByRole("navigation", { name: "Sections" })).toBeVisible();
    await expect(sidebar.getByRole("button", { name: "Search" })).toBeVisible();
    await expect(sidebar.getByRole("button", { name: "New note" })).toBeVisible();
    await expect(sidebar.getByText("Room for a second member")).toBeVisible();
    await expect(page.getByRole("button", { name: "Open menu" })).toBeHidden();
    await expect(page.getByText(/^Notecards\s*\d+$/)).toBeVisible();
    await expectListAndOpenNote(page);
  });
});

test.describe("shell option A at phone width", () => {
  test.use({ viewport: phone });

  test("swaps the sidebar for a menu sheet and shows the list, then the note", async ({
    page,
  }) => {
    await page.goto("/shell/a");

    await expect(page.getByTestId("shell-a-sidebar")).toBeHidden();
    await expect(page.getByRole("banner").getByText("Notecards")).toBeVisible();
    await expectNoSideways(page);
    await expectPhoneListThenNote(page);

    await page.getByRole("button", { name: "Open menu" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("Sample workspace")).toBeVisible();
    await expect(sheet.getByRole("navigation", { name: "Sections" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Search" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "New note" })).toBeVisible();
    await expect(sheet.getByText("Room for a second member")).toBeVisible();
  });
});

test.describe("shell option B at desktop width", () => {
  test.use({ viewport: desktop });

  test("shows the rail and command bar with workspace, sections, search, new note and members beside the list and open note", async ({
    page,
  }) => {
    await page.goto("/shell/b");
    const rail = page.getByTestId("shell-b-rail");
    const bar = page.getByTestId("shell-b-command-bar");

    await expect(rail).toBeVisible();
    await expect(rail.getByRole("button", { name: "Workspace: Sample workspace" })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Inbox" })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Notecards" })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Essays" })).toBeVisible();
    await expect(rail.getByLabel("Room for a second member")).toBeVisible();
    await expect(bar.getByRole("button", { name: "Search or run a command" })).toBeVisible();
    await expect(bar.getByRole("button", { name: "New note" })).toBeVisible();
    await expect(page.getByTestId("shell-b-tab-bar")).toBeHidden();
    await expectListAndOpenNote(page);
  });
});

test.describe("shell option B at phone width", () => {
  test.use({ viewport: phone });

  test("swaps the rail for a tab bar and header and shows the list, then the note", async ({
    page,
  }) => {
    await page.goto("/shell/b");
    const tabBar = page.getByTestId("shell-b-tab-bar");
    const header = page.getByTestId("shell-b-phone-header");

    await expect(page.getByTestId("shell-b-rail")).toBeHidden();
    await expect(tabBar).toBeVisible();
    await expect(tabBar.getByRole("link", { name: "Inbox" })).toBeVisible();
    await expect(tabBar.getByRole("link", { name: "Notecards" })).toBeVisible();
    await expect(tabBar.getByRole("link", { name: "Essays" })).toBeVisible();
    await expect(tabBar.getByRole("button", { name: "Search" })).toBeVisible();
    await expect(header.getByText("Sample workspace")).toBeVisible();
    await expect(header.getByRole("button", { name: "New note" })).toBeVisible();
    await expect(header.getByLabel("Room for a second member")).toBeVisible();
    await expectNoSideways(page);
    await expectPhoneListThenNote(page);
  });
});

test.describe("shell comparison page at phone width", () => {
  test.use({ viewport: phone });

  test("does not scroll sideways", async ({ page }) => {
    await page.goto("/shell");

    await expect(page.getByRole("heading", { level: 1, name: "App shell options" })).toBeVisible();
    await expectNoSideways(page);
  });
});

test.describe("shell comparison page", () => {
  test.use({ viewport: desktop });

  test("frames both options at desktop and phone width beside their Mobbin references", async ({
    page,
  }) => {
    await page.goto("/shell");

    for (const letter of ["A", "B"]) {
      const section = page.getByRole("region", { name: new RegExp(`Option ${letter}`) });
      await expect(section).toBeVisible();

      for (const width of ["desktop", "phone"]) {
        const title = `Option ${letter} at ${width} width`;
        await expect(section.getByTitle(title)).toBeVisible();
        await expect(
          section.frameLocator(`iframe[title="${title}"]`).getByRole("list", { name: "Notecards" }),
        ).toBeVisible();
      }

      const refs = section.getByRole("list", { name: "Mobbin references" });
      await expect(refs.getByRole("link", { name: /^Linear/ }).first()).toBeVisible();
      for (const link of await refs.getByRole("link").all()) {
        await expect(link).toHaveAttribute("href", /^https:\/\/mobbin\.com\/screens\//);
      }
    }
  });
});
