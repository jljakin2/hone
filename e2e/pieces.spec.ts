import type { Page } from "@playwright/test";

import { expect, signedInTest, test } from "./support/accounts";
import { seedLinks, seedNotes } from "./support/notes";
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

function gathered(page: Page) {
  return page.getByRole("region", { name: "Gathered notes" });
}

function stones(page: Page) {
  return page.getByRole("region", { name: "Stepping stones" });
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

test("a writer starts a piece with a first guess at its claim and loose ideas", async ({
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
});

test("a piece can be started without a claim yet", async ({
  page,
  signedIn,
}) => {
  await page.goto("/pieces/new");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/\/pieces\/[0-9a-f-]{36}$/);
  const [pieceId] = await piecesOf(signedIn.id);
  expect(await pieceOf(pieceId)).toEqual({ claim: "", ideas: [], notes: [] });
  await page.goto("/essays");
  await expect(
    page.getByRole("list", { name: "Pieces" }).getByRole("link"),
  ).toHaveText([/No claim yet/]);
});

test("starting a piece while offline keeps the claim and the steps on screen, says it is retrying, and opens it once the network is back", async ({
  page,
  context,
  signedIn,
}) => {
  await page.goto("/pieces/new");
  await claim(page).fill("Notes are how a writer thinks");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Not saved yet. Retrying." })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Steps" })).toBeVisible();
  await expect(claim(page)).toHaveValue("Notes are how a writer thinks");
  await expect(page.getByText(/couldn.t load/i)).toHaveCount(0);

  await context.setOffline(false);
  await expect(page).toHaveURL(/\/pieces\/[0-9a-f-]{36}$/, { timeout: 15_000 });
  await expect(claim(page)).toHaveValue("Notes are how a writer thinks");
  const pieces = await piecesOf(signedIn.id);
  expect(pieces).toHaveLength(1);
  expect(page.url()).toContain(pieces[0]);
});

signedInTest("a piece that is not there shows only that it is not found, with no step's heading", async ({ page }) => {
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

test("the claim stays pinned on the piece and can be changed at any time", async ({
  page,
  signedIn,
}) => {
  const many = Array.from(
    { length: 40 },
    (_, i) => `Loose idea number ${i + 1}`,
  );
  const pieceId = await seedPiece(signedIn.id, {
    claim: "A first guess",
    ideas: many,
  });

  await page.goto(`/pieces/${pieceId}`);
  const steps = page.getByRole("navigation", { name: "Steps" });
  await expect(steps.getByText("Ideas")).toHaveAttribute(
    "aria-current",
    "step",
  );
  // Every other step is a step away.
  await expect(steps.getByRole("link", { name: "Gather" })).toHaveAttribute("href", `/pieces/${pieceId}/gather`);
  await expect(steps.getByRole("link", { name: "Arrange" })).toHaveAttribute("href", `/pieces/${pieceId}/arrange`);
  await expect(steps.getByRole("link", { name: "Write" })).toHaveAttribute("href", `/pieces/${pieceId}/write`);

  // Far down the list, the claim is still in view and can be changed there.
  await ideas(page).getByRole("textbox", { name: "Idea 40" }).click();
  await expect(claim(page)).toBeInViewport();
  await claim(page).fill("A sharper guess");
  await claim(page).press("Enter");
  await expect(page.getByText("Saved")).toBeVisible();
  await expect
    .poll(async () => (await pieceOf(pieceId)).claim)
    .toBe("A sharper guess");

  // Leaving the field saves too, and a line break never gets into the claim.
  await claim(page).fill("Sharper\nstill");
  await ideas(page).getByRole("textbox", { name: "Idea 39" }).click();
  await expect
    .poll(async () => (await pieceOf(pieceId)).claim)
    .toBe("Sharper still");

  await page.reload();
  await expect(claim(page)).toHaveValue("Sharper still");
  await claim(page).fill("");
  await claim(page).press("Enter");
  await expect.poll(async () => (await pieceOf(pieceId)).claim).toBe("");
});

test("the claim cannot be changed before the page can save it, so no edit is lost", async ({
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

test("a writer picks two stepping stones and starts a piece from them", async ({
  page,
  signedIn,
}) => {
  const [writing, drafts, paper, bet] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea" },
    { title: "Drafts stall without a claim", kind: "question" },
    { title: "Paper beats screens", kind: "story" },
    { title: "A claim is a bet", kind: "idea" },
  ]);
  await seedLinks(signedIn.id, [
    [writing, drafts],
    [writing, paper],
    [drafts, bet],
  ]);

  await page.goto(`/notes/${writing}`);
  const region = stones(page);
  // Until the writer starts picking, a stone opens its note.
  await expect(
    region.getByRole("link", { name: "Drafts stall without a claim" }),
  ).toBeVisible();
  await region
    .getByRole("button", { name: "Pick two to start a piece" })
    .click();
  await expect(
    region.getByRole("link", { name: "Drafts stall without a claim" }),
  ).toHaveCount(0);

  const stone = (name: string) =>
    region.getByRole("button", { name, exact: true });
  const start = region.getByRole("button", {
    name: "Start a piece from these",
  });
  await expect(start).toBeDisabled();

  await stone("This note: Writing is thinking").click();
  await stone("Paper beats screens").click();
  await expect(stone("Paper beats screens")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(region.getByText("2 of 2 picked")).toBeVisible();
  // With two picked, the rest wait until one is put back.
  await expect(stone("A claim is a bet")).toBeDisabled();
  await stone("Paper beats screens").click();
  await expect(stone("Paper beats screens")).toHaveAttribute(
    "aria-pressed",
    "false",
  );

  // A far stone can be picked from the keyboard.
  await stone("A claim is a bet").focus();
  await page.keyboard.press("Space");
  await expect(stone("A claim is a bet")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Escape puts the stones back as they were, and nothing is started.
  await page.keyboard.press("Escape");
  await expect(
    region.getByRole("link", { name: "Drafts stall without a claim" }),
  ).toBeVisible();
  expect(await piecesOf(signedIn.id)).toEqual([]);

  await region
    .getByRole("button", { name: "Pick two to start a piece" })
    .click();
  await stone("This note: Writing is thinking").click();
  await stone("A claim is a bet").click();
  await start.click();

  await expect(page).toHaveURL(/\/pieces\/[0-9a-f-]{36}$/);
  const [pieceId] = await piecesOf(signedIn.id);
  expect(await pieceOf(pieceId)).toEqual({
    claim: "",
    ideas: [],
    notes: [writing, bet].sort(),
  });
  await expect(claim(page)).toHaveValue("");
  await expect(gathered(page).getByRole("link")).toHaveText([
    /^A claim is a bet/,
    /^Writing is thinking/,
  ]);
});

test("notes open from the ideas step, with a way back to the piece", async ({
  page,
  signedIn,
}) => {
  const [writing] = await seedNotes(signedIn.id, [
    { title: "Writing is thinking", kind: "idea" },
    { title: "Paper beats screens", kind: "story" },
  ]);
  const pieceId = await seedPiece(signedIn.id, {
    claim: "Think on paper first",
    notes: [writing],
  });

  await page.goto(`/pieces/${pieceId}`);
  await gathered(page)
    .getByRole("link", { name: "Writing is thinking" })
    .click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(
    "Writing is thinking",
  );
  await page.getByRole("link", { name: "Back to the piece" }).click();
  await expect(page).toHaveURL(`/pieces/${pieceId}`);

  // Any of the writer's notes can be found by title and opened from here.
  const find = page.getByRole("combobox", { name: "Open a note" });
  await find.fill("paper");
  await page.getByRole("option", { name: "Paper beats screens" }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(
    "Paper beats screens",
  );
  await page.getByRole("link", { name: "Back to the piece" }).click();
  await expect(claim(page)).toHaveValue("Think on paper first");
});

test("ideas typed in quick succession are all kept when the writer moves on at once", async ({
  page,
  signedIn,
}) => {
  const pieceId = await seedPiece(signedIn.id, { claim: "A first guess" });
  const many = Array.from({ length: 35 }, (_, i) => `Quick idea ${i + 1}`);

  await page.goto(`/pieces/${pieceId}`);
  // Saves are server actions, sent one at a time. Ideas that wait go together.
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
});

test("leaving while an idea or the claim is still saving asks first, and nothing is lost", async ({
  page,
  signedIn,
}) => {
  const pieceId = await seedPiece(signedIn.id, { claim: "A first guess" });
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
    .toMatchObject({ claim: "A guess made at the last moment", ideas: few });
});
