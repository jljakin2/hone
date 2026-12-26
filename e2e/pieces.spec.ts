import type { Page } from "@playwright/test";

import { expect, test } from "./support/accounts";
import { pieceOf, seedPiece } from "./support/pieces";

function claim(page: Page) {
  return page.getByRole("textbox", { name: "Claim" });
}

function ideas(page: Page) {
  return page.getByRole("region", { name: "Ideas" });
}

function newIdea(page: Page) {
  return ideas(page).getByRole("textbox", { name: "New idea" });
}

test("A10 ideas typed in quick succession are all kept when the writer moves on at once, and leaving mid-save asks first", async ({
  page,
  signedIn,
}) => {
  const pieceId = await seedPiece(signedIn.id, { claim: "A first guess" });
  const many = Array.from({ length: 35 }, (_, i) => `Quick idea ${i + 1}`);

  await page.goto(`/pieces/${pieceId}`);
  // Saves are server actions, sent one at a time. Ideas that wait go together.
  // Each takes a fifth of a second, as over a real network, so some must wait.
  await page.route("**/*", async (route) => {
    if (route.request().headers()["next-action"]) await new Promise((resolve) => setTimeout(resolve, 200));
    await route.continue().catch(() => undefined);
  });
  let saves = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      saves += 1;
    }
  });
  // As fast as the writer can type: no waiting for one idea before the next.
  for (const text of many) {
    await newIdea(page).fill(text);
    await newIdea(page).press("Enter");
  }
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Atomic Essays" }).click();
  await expect(page.getByRole("heading", { name: "Atomic Essays" })).toBeVisible();

  await expect
    .poll(async () => (await pieceOf(pieceId)).ideas, { timeout: 15_000 })
    .toEqual(many);
  expect(saves).toBeLessThan(many.length / 2);

  // Leaving while ideas and the claim are still saving asks first, and nothing is lost.
  const few = Array.from({ length: 8 }, (_, i) => `Late idea ${i + 1}`);

  await page.goto(`/pieces/${pieceId}`);
  for (const text of few) {
    await newIdea(page).fill(text);
    await newIdea(page).press("Enter");
  }
  await claim(page).fill("A guess made at the last moment");
  await claim(page).press("Enter");

  const asked = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  // The writer stays, and the saves finish.
  await dialog.dismiss();

  await expect
    .poll(async () => pieceOf(pieceId), { timeout: 15_000 })
    .toMatchObject({ claim: "A guess made at the last moment", ideas: [...many, ...few] });
});

test("A11 the claim cannot be changed before the page can save it, so no edit is lost", async ({
  page,
  signedIn,
}) => {
  const pieceId = await seedPiece(signedIn.id, { claim: "Sharper still" });

  // The page's scripts are held back, so the claim shows before it can save.
  let release!: () => void;
  const ready = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
    await ready;
    await route.continue();
  });
  await page.goto(`/pieces/${pieceId}`, { waitUntil: "commit" });
  await expect(claim(page)).toHaveValue("Sharper still");
  await expect(claim(page)).not.toBeEditable();

  release();
  await claim(page).fill("");
  await claim(page).press("Enter");
  await expect(page.getByText("Saved")).toBeVisible();
  await expect.poll(async () => (await pieceOf(pieceId)).claim).toBe("");
});
