import type { Page } from "@playwright/test";

import { expect, test } from "./support/accounts";
import { pieceOf, piecesOf, seedPiece } from "./support/pieces";

function claim(page: Page) {
  return page.getByRole("textbox", { name: "Claim" });
}

function ideas(page: Page) {
  return page.getByRole("region", { name: "Ideas" });
}

function newIdea(page: Page) {
  return ideas(page).getByRole("textbox", { name: "New idea" });
}

async function addIdea(page: Page, text: string) {
  await newIdea(page).fill(text);
  await newIdea(page).press("Enter");
  await expect(
    ideas(page)
      .getByRole("textbox", { name: /^Idea \d+$/ })
      .last(),
  ).toHaveValue(text);
  await expect(newIdea(page)).toBeFocused();
}

test("A9 a writer starts a piece with a first guess at its claim and loose ideas", async ({
  page,
  signedIn,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Sections" })
    .getByRole("link", { name: "Essays" })
    .click();
  await expect(page).toHaveURL("/essays");
  await expect(page.getByText("No pieces yet.")).toBeVisible();
  await page.getByRole("link", { name: "Start a piece" }).click();

  await expect(page).toHaveURL("/pieces/new");
  await claim(page).fill("Writing well starts with knowing what you think");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/\/pieces\/[0-9a-f-]{36}$/);
  const [pieceId] = await piecesOf(signedIn.id);

  await expect(
    page.getByRole("navigation", { name: "Steps" }).getByText("Ideas"),
  ).toHaveAttribute("aria-current", "step");
  await expect(claim(page)).toHaveValue(
    "Writing well starts with knowing what you think",
  );
  await expect(newIdea(page)).toBeFocused();

  await addIdea(page, "Most drafts stall on the second paragraph");
  await addIdea(page, "A claim is a bet you can lose");
  await addIdea(page, "Paper first, screen second");

  // Edit in place, move one up, and take one out.
  const second = ideas(page).getByRole("textbox", { name: "Idea 2" });
  await second.fill("A claim is a bet you could lose");
  await second.press("Enter");
  await ideas(page).getByRole("button", { name: "Move idea 3 up" }).click();
  // The buttons show over an idea when the pointer is on it.
  await ideas(page).getByRole("textbox", { name: "Idea 1" }).hover();
  await ideas(page).getByRole("button", { name: "Remove idea 1" }).click();

  const expected = [
    "Paper first, screen second",
    "A claim is a bet you could lose",
  ];
  await expect
    .poll(() => pieceOf(pieceId))
    .toEqual({
      claim: "Writing well starts with knowing what you think",
      ideas: expected,
      notes: [],
    });

  // From the keyboard, Alt and an arrow move the idea the cursor is in.
  await ideas(page)
    .getByRole("textbox", { name: "Idea 2" })
    .press("Alt+ArrowUp");
  await expect
    .poll(async () => (await pieceOf(pieceId)).ideas)
    .toEqual([...expected].reverse());

  await page.reload();
  await expect(
    ideas(page).getByRole("textbox", { name: "Idea 1" }),
  ).toHaveValue(expected[1]);
  await expect(
    ideas(page).getByRole("textbox", { name: "Idea 2" }),
  ).toHaveValue(expected[0]);

  await page.getByRole("link", { name: "Essays" }).click();
  await expect(
    page.getByRole("list", { name: "Pieces" }).getByRole("link"),
  ).toHaveText([/Writing well starts with knowing what you think/]);

  // Each step draws its heading in its placeholder, so it shows at once, but
  // a piece that is not there shows only that it is not found.
  const missing = "00000000-0000-4000-8000-000000000000";
  for (const [path, step] of [
    ["", "Ideas"],
    ["/gather", "Gather"],
    ["/arrange", "Arrange"],
    ["/write", "Write"],
  ]) {
    await page.goto(`/pieces/${missing}${path}`);
    await expect(page.getByText("This page could not be found.")).toBeVisible();
    await expect(page.getByRole("heading", { name: step, exact: true }), step).toHaveCount(0);
  }
});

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
  await page.getByRole("link", { name: "Essays" }).click();
  await expect(page.getByRole("heading", { name: "Essays" })).toBeVisible();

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
