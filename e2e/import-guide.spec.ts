import path from "node:path";

import type { Page } from "@playwright/test";

import { expect, test } from "./support/accounts";
import { chooseFolder, row, sampleVault } from "./support/vault";

// Wrong picks: a folder holding two vaults, one above a vault, one with no
// notes, and one inside a vault whose links point outside it.
const folder = (name: string) => path.resolve("e2e/fixtures/folders", name);

const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const quickSteps = (page: Page) => page.getByRole("list", { name: "The fastest way in" });
const guide = (page: Page) => page.getByRole("region", { name: "Where is my vault?" });
// Reading a vault ends in one server action that makes four round trips, one
// after another, to the shared development database: the session, the
// workspace, the note paths and the tag names. Alone it takes 0.5 to 1.1 s;
// with other runs on the same database it has taken 6.3 s. Assertions that
// wait on that read allow 15 s. Wrong picks are named without the server.
const afterRead = { timeout: 15_000 };

const iPhone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1";
const android =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

const longName = "Zettelkasten Research and Reading Notes";
const unbrokenName = "ZettelkastenResearchAndReadingNotesFromTwentyTwentyFourOnwardsKeptInOneVaul";

async function fitsSideways(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, "the page does not scroll sideways").toBeLessThanOrEqual(client);
}

// Next.js keeps an empty alert of its own for route changes, so look inside the page.
const alert = (page: Page) => page.getByRole("region", { name: "Import notes" }).getByRole("alert");

test.describe("on a Mac", () => {
  test.use({ userAgent: mac });

  test("shows the fastest way in without opening anything", async ({ page, signedIn }) => {
    void signedIn;
    await page.goto("/import");
    const steps = quickSteps(page).getByRole("listitem");
    await expect(steps).toHaveText([
      /In Obsidian, right-click any note and choose Reveal in Finder\./,
      /Drag your vault folder onto this page, or press Choose a folder and pick it\./,
    ]);
    await expect(guide(page)).toBeHidden();
  });

  test("opens Where is my vault in place, with the Mac first and iCloud's hidden path", async ({ page, signedIn }) => {
    void signedIn;
    await page.goto("/import");
    await page.getByRole("button", { name: "Where is my vault?" }).click();
    await expect(page).toHaveURL("/import");

    const headings = guide(page).getByRole("heading", { level: 3 });
    await expect(headings).toHaveText(["From inside Obsidian", "On a Mac", "On Windows", "Synced with iCloud"]);
    await expect(guide(page)).toContainText("Copy path");
    await expect(guide(page)).toContainText("iCloud Drive → Obsidian");
    await expect(guide(page)).toContainText("~/Library/Mobile Documents/iCloud~md~obsidian/Documents");
    await expect(guide(page).locator("kbd").first()).toBeVisible();
    await expect(guide(page)).toContainText("⌘ Shift G");

    await page.getByRole("button", { name: "Where is my vault?" }).click();
    await expect(guide(page)).toBeHidden();
  });
});

test.describe("on Windows", () => {
  test.use({ userAgent: windows });

  test("names Windows' menu item and puts Windows first", async ({ page, signedIn }) => {
    void signedIn;
    await page.goto("/import");
    await expect(quickSteps(page).getByRole("listitem").first()).toHaveText(
      /In Obsidian, right-click any note and choose Show in system explorer\./,
    );
    await page.getByRole("button", { name: "Where is my vault?" }).click();
    await expect(guide(page).getByRole("heading", { level: 3 })).toHaveText([
      "From inside Obsidian",
      "On Windows",
      "On a Mac",
      "Synced with iCloud",
    ]);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("says plainly that a vault needs a computer when the browser cannot pick a folder", async ({ page, signedIn }) => {
    void signedIn;
    await page.addInitScript(() => {
      delete (HTMLInputElement.prototype as { webkitdirectory?: boolean }).webkitdirectory;
    });
    await page.goto("/import");
    await expect(page.getByText("Bringing in a vault needs a computer.")).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await expect(page.getByText("Choose a folder")).toHaveCount(0);
    await expect(page.getByText("Drop a folder here")).toHaveCount(0);
  });

  test.describe("an iPhone", () => {
    test.use({ userAgent: iPhone });

    test("offers the picker with phone steps when the browser can pick a folder", async ({ page, signedIn }) => {
      void signedIn;
      await page.goto("/import");
      await expect(page.getByText("A computer is the surest way to bring in a vault.")).toBeVisible();
      await expect(quickSteps(page)).toContainText("iCloud Drive → Obsidian");
      await expect(page.getByLabel("Choose a folder")).toBeAttached();
      await expect(page.getByText("Drop a folder here")).toHaveCount(0);
    });
  });

  test.describe("an Android phone", () => {
    test.use({ userAgent: android });

    test("leaves iCloud out of the phone steps", async ({ page, signedIn }) => {
      void signedIn;
      await page.goto("/import");
      await expect(quickSteps(page)).toContainText("Pick the folder with your vault’s name.");
      await expect(quickSteps(page)).not.toContainText("iCloud");
    });
  });
});

for (const [width, height] of [
  [390, 844],
  [1280, 900],
]) {
  test.describe(`${width}px wide`, () => {
    test.use({ viewport: { width, height } });

    for (const name of [longName, unbrokenName]) {
      test(`a ${name.length}-character vault name wraps instead of widening the page`, async ({ page, signedIn }) => {
        void signedIn;
        await page.goto("/import");
        await chooseFolder(page, folder(name));
        await expect(page.getByRole("button", { name: `Bring in “${name}” only` })).toBeVisible();
        await fitsSideways(page);
      });
    }

    test("a long unbroken folder name in the notice wraps too", async ({ page, signedIn }) => {
      void signedIn;
      await page.goto("/import");
      await chooseFolder(page, folder(`inside-a-vault/${unbrokenName}`));
      await expect(page.getByText("may be a folder inside your vault")).toBeVisible(afterRead);
      await fitsSideways(page);
    });
  });
}

test("names the vaults in a folder that holds several, and brings in one of them", async ({ page, signedIn }) => {
  void signedIn;
  await page.goto("/import");
  await chooseFolder(page, folder("Obsidian"));

  await expect(alert(page)).toContainText("You picked “Obsidian”. It holds 2 vaults: Home and Work. Choose one of them.");
  await expect(page.getByRole("region", { name: "What will come in" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Import/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Bring in “Work” only" }).click();
  const preview = page.getByRole("region", { name: "What will come in" });
  await expect(row(preview, "Notes")).toHaveText("1 new", afterRead);
  await expect(page.getByRole("button", { name: "Import 1 note" })).toBeEnabled();
});

test("points to the vault inside a folder picked above it", async ({ page, signedIn }) => {
  void signedIn;
  await page.goto("/import");
  await chooseFolder(page, folder("Documents"));

  await expect(alert(page)).toContainText(
    "You picked “Documents”. Your vault is “Notes”, inside it at Writing/Notes. Choose “Notes”.",
  );
  await expect(page.getByRole("button", { name: /^Import/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Bring in “Notes” only" }).click();
  const preview = page.getByRole("region", { name: "What will come in" });
  await expect(row(preview, "Notes")).toHaveText("2 new", afterRead);
  await expect(row(preview, "Links")).toHaveText("1 new");
  await expect(row(preview, "Not brought in")).toHaveText("1");
});

test("says what was picked when a folder has no notes", async ({ page, signedIn }) => {
  void signedIn;
  await page.goto("/import");
  await chooseFolder(page, folder("Downloads"));

  await expect(alert(page)).toContainText(
    "You picked “Downloads”: 2 files, and none is a Markdown note. Choose your vault: the folder with your vault’s name.",
  );
  await expect(page.getByRole("button", { name: /^Import/ })).toHaveCount(0);
});

test("warns that a folder whose links point outside it may be part of a vault", async ({ page, signedIn }) => {
  void signedIn;
  await page.goto("/import");
  await chooseFolder(page, folder("ideas"));

  await expect(page.getByRole("status").filter({ hasText: "may be a folder inside your vault" })).toContainText(
    "You picked “ideas”. It has no .obsidian folder, and 4 of its 5 links point to notes outside it, so it may be a folder inside your vault. To bring in the whole vault, choose the folder that holds “ideas”.",
    afterRead,
  );
  await expect(page.getByRole("button", { name: "Import 2 notes" })).toBeEnabled();
});

test("a vault picked at its top shows no warning", async ({ page, signedIn }) => {
  void signedIn;
  await page.goto("/import");
  await chooseFolder(page, sampleVault);
  await expect(page.getByRole("button", { name: "Import 4 notes" })).toBeEnabled(afterRead);
  await expect(page.getByText("may be a folder inside your vault")).toHaveCount(0);
  await expect(alert(page)).toHaveCount(0);
});
