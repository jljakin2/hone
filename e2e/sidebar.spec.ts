import type { Locator, Page } from "@playwright/test";

import { expect, signedInTest as test } from "./support/accounts";
import { seedNotes } from "./support/notes";
import { seedPiece } from "./support/pieces";

const order = ["workspace menu", "New note", "Search notes", "Home", "Inbox", "Notecards", "Essays"];

/** The sidebar's top-level rows, top to bottom, each with where it sits. */
async function rows(scope: Locator) {
  return scope.locator('[data-sidebar="menu-button"]').evaluateAll((buttons) =>
    buttons
      .filter((button) => button.getBoundingClientRect().height > 0)
      .map((button) => {
        const box = button.getBoundingClientRect();
        const name = button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "";
        return { name, top: box.top, bottom: box.bottom };
      }),
  );
}

/** The rows are the actions, then the places, in that order, with a clear gap between the two groups. */
async function expectHierarchy(scope: Locator) {
  const names = async () =>
    (await rows(scope)).map((row) => (/workspace menu/.test(row.name) ? "workspace menu" : row.name));
  // The sidebar streams in after the frame's skeleton, so wait for its rows.
  await expect.poll(names).toEqual(order);
  const found = await rows(scope);
  const search = found[2];
  const home = found[3];
  const step = found[2].top - found[1].bottom;
  // The places start well clear of the actions above them: at least twice the space between two actions.
  expect(home.top - search.bottom).toBeGreaterThanOrEqual(Math.max(12, step * 2));
}

async function sidebarWidth(page: Page) {
  // The part of shadcn's sidebar that takes up width on a desktop. The loading
  // skeleton has one too, so pick the one with the sections in it.
  const box = await page
    .locator('[data-slot="sidebar-container"]')
    .filter({ has: page.getByRole("navigation", { name: "Sections" }) })
    .boundingBox();
  return box?.width ?? 0;
}

test("the sidebar can be collapsed to an icon rail and expanded again, and stays as the writer left it", async ({
  page,
}) => {
  await page.goto("/notecards");
  const sections = page.getByRole("navigation", { name: "Sections" });

  // Open by default, with the sections named.
  await expect(sections.getByRole("link", { name: "Inbox" })).toBeVisible();
  await expect(sections.getByText("Notecards")).toBeVisible();
  await expect.poll(() => sidebarWidth(page)).toBeGreaterThan(200);

  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await expect.poll(() => sidebarWidth(page)).toBeLessThan(64);
  await expect(sections.getByText("Notecards")).toBeHidden();

  // Each icon still names its section.
  await sections.getByRole("link", { name: "Inbox" }).hover();
  // Base UI tooltips have no role: the link's own name is what is read out.
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText("Inbox");

  await page.reload();
  await expect.poll(() => sidebarWidth(page)).toBeLessThan(64);

  // The rail keeps the open sidebar's order and grouping.
  const rail = page.locator('[data-slot="sidebar"][data-state="collapsed"]').filter({ has: sections });
  await expectHierarchy(rail);
  await rail.getByRole("button", { name: /workspace menu/ }).click();
  await expect(page.getByRole("menu").getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  await page.keyboard.press("Escape");

  await sections.getByRole("link", { name: "Inbox" }).click();
  await expect(page).toHaveURL("/inbox");
  await expect.poll(() => sidebarWidth(page)).toBeLessThan(64);

  // The keyboard shortcut opens it again.
  await page.locator("body").press("ControlOrMeta+b");
  await expect.poll(() => sidebarWidth(page)).toBeGreaterThan(200);
  await expect(sections.getByText("Notecards")).toBeVisible();

  await page.reload();
  await expect.poll(() => sidebarWidth(page)).toBeGreaterThan(200);
});

test("the frame holds its shape while it loads, with the sidebar as the writer left it", async ({ page }) => {
  await page.goto("/notecards");
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await expect.poll(() => sidebarWidth(page)).toBeLessThan(64);

  // Before every frame is painted, note the widest sidebar on screen, the
  // loading skeleton's included.
  await page.addInitScript(() => {
    const painted: number[] = [];
    Object.assign(window, { painted });
    const watch = () => {
      const widths = [...document.querySelectorAll('[data-slot="sidebar-container"]')].map(
        (el) => el.getBoundingClientRect().width,
      );
      painted.push(Math.max(0, ...widths));
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Inbox" })).toBeVisible();

  const painted = await page.evaluate(() => (window as unknown as { painted: number[] }).painted);
  expect(painted.some((width) => width > 0)).toBe(true);
  expect(Math.max(...painted)).toBeLessThan(64);
});

test("on a phone the sidebar opens as a menu sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/notecards");
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden();

  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expectHierarchy(sheet);
  await sheet.getByRole("button", { name: /workspace menu/ }).click();
  await expect(page.getByRole("menu").getByRole("menuitem", { name: "Export notes" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await sheet.getByRole("link", { name: "Inbox" }).click();

  await expect(page).toHaveURL("/inbox");
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("the workspace menu holds members, import, export, theme and sign out, and nothing sits at the sidebar's foot", async ({
  page,
  signedIn,
}) => {
  await page.goto("/notecards");
  const sidebar = page.locator('[data-slot="sidebar"]').filter({ has: page.getByRole("navigation", { name: "Sections" }) });
  await expect(sidebar.locator('[data-slot="sidebar-footer"]')).toHaveCount(0);
  await expect(sidebar.getByRole("button", { name: "Sign out" })).toHaveCount(0);

  await sidebar.getByRole("button", { name: /My workspace, workspace menu/ }).click();
  const menu = page.getByRole("menu");
  await expect(menu).toContainText(signedIn.email);
  await expect(menu.getByRole("menuitem")).toHaveText(["Members", "Import notes", "Export notes", "Theme", "Sign out"]);

  await menu.getByRole("menuitem", { name: "Members" }).click();
  const members = page.getByRole("menu").filter({ hasText: "Owner" });
  await expect(members).toContainText(signedIn.email);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await sidebar.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Import notes" }).click();
  await expect(page).toHaveURL("/import");
  // Workspace pages mark the menu they are reached from.
  await expect(sidebar.getByRole("button", { name: /workspace menu/ })).toHaveAttribute("data-active");
});

test("the places stand apart from the actions above them, with the inbox count and the essays under Essays", async ({
  page,
  signedIn,
}) => {
  await seedNotes(signedIn.id, [
    { title: "Heard on the train", inInbox: true },
    { title: "A walk clears the outline", inInbox: true },
  ]);
  await seedPiece(signedIn.id, { claim: "" });
  await seedPiece(signedIn.id, { claim: "Think on paper first" });

  await page.goto("/notecards");
  const sidebar = page.locator('[data-slot="sidebar"]').filter({ has: page.getByRole("navigation", { name: "Sections" }) });
  await expectHierarchy(sidebar);

  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Inbox" }) })).toContainText("2");

  const essays = sections.getByRole("list", { name: "Essays in progress" });
  await expect(essays.getByRole("link")).toHaveText(["Think on paper first", "No claim yet"]);

  // Colour and indent tell the levels apart: actions are quiet, places are plain,
  // and the essays sit quieter again, indented under Essays.
  const style = (locator: Locator) =>
    locator.evaluate((el) => {
      const css = getComputedStyle(el);
      return { color: css.color, left: el.getBoundingClientRect().left };
    });
  const action = await style(sidebar.getByRole("link", { name: "New note" }));
  const place = await style(sections.getByRole("link", { name: "Essays", exact: true }));
  const essay = await style(essays.getByRole("link", { name: "Think on paper first" }));
  expect(action.color).not.toBe(place.color);
  expect(essay.color).not.toBe(place.color);
  expect(essay.left).toBeGreaterThan(place.left + 8);
});

test("wherever the writer is, the sidebar marks the place and the page names it", async ({ page, signedIn }) => {
  const [waiting, filed] = await seedNotes(signedIn.id, [
    { title: "Heard on the train", inInbox: true },
    { title: "Paper beats screens", kind: "idea" },
  ]);
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first" });
  const sections = page.getByRole("navigation", { name: "Sections" });
  const current = sections.locator('a[aria-current="page"]');

  for (const [path, place, title] of [
    ["/", "Home", "Home · Hone"],
    ["/inbox", "Inbox", "Inbox · Hone"],
    ["/notecards", "Notecards", "Notecards · Hone"],
    ["/essays", "Essays", "Essays · Hone"],
  ] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole("heading", { level: 1, name: place })).toBeVisible();
    await expect(current).toHaveText([place]);
  }

  // A note is in the place it is filed under, and the tab names the note.
  await page.goto(`/notes/${waiting}`);
  await expect(current).toHaveText(["Inbox"]);
  await expect(page).toHaveTitle("Heard on the train · Hone");
  await page.goto(`/notes/${filed}`);
  await expect(current).toHaveText(["Notecards"]);
  await expect(page).toHaveTitle("Paper beats screens · Hone");

  // A piece marks Essays and itself under it, on every step, and the tab names the piece and the step.
  for (const [step, name] of [["", "Ideas"], ["/gather", "Gather"], ["/write", "Write"]] as const) {
    await page.goto(`/pieces/${pieceId}${step}`);
    await expect(sections.getByRole("link", { name: "Essays", exact: true })).toHaveAttribute("data-active");
    await expect(current).toHaveText(["Think on paper first"]);
    await expect(page).toHaveTitle(`Think on paper first · ${name} · Hone`);
  }
});

test("a piece with no claim yet still names itself in the tab, and a long title or claim is cut short", async ({
  page,
  signedIn,
}) => {
  const long = "A claim that runs on and on, well past what a browser tab could ever show of it";
  const [longNote] = await seedNotes(signedIn.id, [{ title: long, kind: "story" }]);
  const unclaimed = await seedPiece(signedIn.id, { claim: "" });
  const rambling = await seedPiece(signedIn.id, { claim: long });

  await page.goto(`/notes/${longNote}`);
  await expect(page).toHaveTitle(/^A claim that runs on and on.*… · Hone$/);
  await page.goto(`/pieces/${unclaimed}/arrange`);
  await expect(page).toHaveTitle("No claim yet · Arrange · Hone");
  await page.goto(`/pieces/${rambling}`);
  await expect(page).toHaveTitle(/^A claim that runs on and on.*… · Ideas · Hone$/);
  expect((await page.title()).length).toBeLessThan(long.length);
});

test("Search notes puts the cursor in the search field, from anywhere and from Notecards itself", async ({ page }) => {
  const search = page.getByRole("link", { name: "Search notes" });
  const field = page.getByRole("searchbox", { name: "Search notes" });
  for (const from of ["/", "/notecards"]) {
    await page.goto(from);
    await search.click();
    await expect(page).toHaveURL(/\/notecards/);
    await expect(field).toBeFocused();
  }

  // Moving about keeps earlier pages in the document, hidden; the cursor still lands in the one on screen.
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveTitle("Home · Hone");
  await search.click();
  await expect(field).toBeFocused();
  await page.getByRole("link", { name: "Inbox" }).click();
  await expect(page).toHaveTitle("Inbox · Hone");
  await page.getByRole("link", { name: "Notecards" }).click();
  await expect(page).toHaveTitle("Notecards · Hone");
  await page.getByRole("heading", { name: "Notecards" }).click();
  await search.click();
  await expect(field).toBeFocused();
});

test("on a phone Search notes closes the menu and leaves the cursor in the search field", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const field = page.getByRole("searchbox", { name: "Search notes" });
  for (const from of ["/", "/notecards"]) {
    await page.goto(from);
    await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
    await page.getByRole("link", { name: "Search notes" }).click();
    // The menu hands focus back as it finishes closing, so look once it has gone.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(field).toBeFocused();
  }
});

/** Where an element starts and how wide it is, to the pixel. */
async function columnBox(locator: Locator) {
  await expect(locator).toBeVisible();
  const box = (await locator.boundingBox())!;
  return { x: Math.round(box.x), width: Math.round(box.width) };
}

test("the page column keeps its width coming back from a piece's steps to Home and Inbox", async ({ page, signedIn }) => {
  const [paper] = await seedNotes(signedIn.id, [
    { title: "Paper beats screens", kind: "idea" },
    { title: "Heard on the train", inInbox: true },
  ]);
  await seedPiece(signedIn.id, { claim: "Think on paper first", ideas: ["Name the claim"], notes: [paper] });
  await page.setViewportSize({ width: 1440, height: 900 });
  const sections = page.getByRole("navigation", { name: "Sections" });
  const continueCard = page.getByRole("region", { name: "Continue" });

  await page.goto("/inbox");
  const capture = page.getByRole("textbox", { name: "New capture" });
  const inbox = await columnBox(capture);
  await page.goto("/");
  const home = await columnBox(continueCard);

  // Continue, walk the steps, then back through the sidebar without a reload.
  await continueCard.getByRole("link", { name: /^Continue at/ }).click();
  const steps = page.getByRole("navigation", { name: "Steps" });
  for (const step of ["Arrange", "Write", "Gather"]) {
    await steps.getByRole("link", { name: step }).click();
    await expect(steps.getByRole("link", { name: step })).toHaveAttribute("aria-current", "step");
  }
  await sections.getByRole("link", { name: "Home" }).click();
  expect(await columnBox(continueCard)).toEqual(home);

  await continueCard.getByRole("link", { name: /^Continue at/ }).click();
  await steps.getByRole("link", { name: "Write" }).click();
  await expect(steps.getByRole("link", { name: "Write" })).toHaveAttribute("aria-current", "step");
  await sections.getByRole("link", { name: "Inbox" }).click();
  await expect(page).toHaveURL("/inbox");
  expect(await columnBox(capture)).toEqual(inbox);
});

test("the step bar and the claim stay in the same place on every step of a piece", async ({ page, signedIn }) => {
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first", ideas: ["Name the claim"] });
  await page.setViewportSize({ width: 1440, height: 900 });
  const steps = page.getByRole("navigation", { name: "Steps" });
  const claim = page.getByRole("textbox", { name: "Claim" });
  const where = async () => ({ steps: await columnBox(steps.getByRole("list")), claim: (await columnBox(claim)).x });

  await page.goto(`/pieces/${pieceId}`);
  const ideas = await where();
  // Walk the steps without a reload, and back to Ideas, as a writer would.
  for (const step of ["Gather", "Arrange", "Write", "Ideas"]) {
    await steps.getByRole("link", { name: step }).click();
    await expect(steps.getByRole("link", { name: step })).toHaveAttribute("aria-current", "step");
    expect((await where()).steps.x, step).toBe(ideas.steps.x);
    expect((await where()).claim, step).toBe(ideas.claim);
  }

  // Starting a piece puts its claim where the piece will keep it.
  await page.goto("/pieces/new");
  expect((await columnBox(claim)).x).toBe(ideas.claim);
});
