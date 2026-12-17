import type { BrowserContext, Locator, Page } from "@playwright/test";

import { expect, test } from "./support/accounts";
import { seedLinks, seedNotes } from "./support/notes";
import { boardOf, pieceOf, seedBoard, seedPiece } from "./support/pieces";
import * as budget from "./support/speed-budgets";

// Speed of thought (decision 0017): every wait the writer could feel, held to
// the budgets in e2e/support/speed-budgets.ts. Times are taken in the page,
// from the click or key to the frame that shows the result, as the inbox's
// test does.

const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

type World = { pieceId: string; noteId: string; noteTitle: string; claim: string };

/** A workspace with enough in it for every page to have something to show. */
async function seedWorld(accountId: string): Promise<World> {
  const titles = Array.from({ length: 12 }, (_, i) => `Speed note ${i + 1}`);
  const ids = await seedNotes(accountId, [
    ...titles.map((title, i) => ({
      title,
      kind: "idea",
      body: "Paper holds attention.",
      tags: [i % 2 ? "craft" : "memory"],
    })),
    { title: "", body: "A capture waiting in the inbox", inInbox: true },
  ]);
  await seedLinks(accountId, [[ids[0], ids[1]]]);
  const claim = "Notes are how a writer thinks";
  const pieceId = await seedPiece(accountId, {
    claim,
    ideas: ["First point", "Second point"],
    notes: [ids[2], ids[3]],
  });
  await seedBoard(pieceId, [{ idea: "First point", x: 0, y: 0 }]);
  return { pieceId, noteId: ids[0], noteTitle: titles[0], claim };
}

// Each wait is timed this many times, and the median counts, so one slow
// frame from the machine running the tests does not fail the suite. The tries
// go round every page in turn, so a few busy seconds on the machine fall on one
// try of each page, not on all of one page's.
const tries = 5;
// Five tries of each page, on a phone with the CPU slowed, take a few minutes.
const longTest = 300_000;

function middle(times: number[]) {
  return [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
}

function medians(times: Map<budget.Place, number[]>) {
  return Object.fromEntries([...times].map(([place, each]) => [place, Math.round(middle(each))])) as Partial<
    Record<budget.Place, number>
  >;
}

/** Notes what was measured in the test's report, to set and check budgets by. */
function report(what: string, times: Record<string, number>) {
  test.info().annotations.push({ type: what, description: JSON.stringify(times) });
}

async function slowCpu(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

/** Waits until the page has nothing left to load, so the links on it have prefetched what they can. */
async function settle(page: Page) {
  await page.waitForLoadState("load");
  await page.waitForLoadState("networkidle");
}

/**
 * Clicks the element in the page and returns how long until the page at `path`
 * shows its frame and a visible <h1> reading `heading`.
 */
async function timeToFrame(target: Locator, path: string, heading: string) {
  return target.evaluate(
    async (element, { path, heading }) => {
      const shown = () =>
        location.pathname === path &&
        [...document.querySelectorAll("main h1")].some((h1) => h1.checkVisibility() && h1.textContent?.trim() === heading);
      const start = performance.now();
      (element as HTMLElement).click();
      while (!shown()) {
        if (performance.now() - start > 10_000) return Infinity;
        await new Promise(requestAnimationFrame);
      }
      return performance.now() - start;
    },
    { path, heading },
  );
}

/**
 * The first piece of HTML the server sends for a page, with the writer's
 * session, as the browser gets it. Uncompressed, so a piece is one write of
 * the server's: the page's shell, sent before anything the session decides.
 */
async function firstChunk(page: Page, url: URL) {
  const cookie = (await page.context().cookies()).map(({ name, value }) => `${name}=${value}`).join("; ");
  const response = await fetch(url, { headers: { cookie, "accept-encoding": "identity" }, redirect: "manual" });
  expect(response.status, url.pathname).toBe(200);
  const reader = response.body!.getReader();
  const { value } = await reader.read();
  await reader.cancel();
  return new TextDecoder().decode(value);
}

type Stop = { place: budget.Place; path: string; heading: string; from: string; link: (page: Page) => Locator };

function stops({ pieceId }: World): Stop[] {
  const section = (name: string) => (page: Page) =>
    page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name, exact: true });
  const step = (name: string) => (page: Page) =>
    page.getByRole("navigation", { name: "Steps" }).getByRole("link", { name, exact: true });
  const menu = (name: string) => (page: Page) => page.getByRole("menuitem", { name });
  const piece = `/pieces/${pieceId}`;
  return [
    { place: "Home", path: "/", heading: "Home", from: "/essays", link: section("Home") },
    { place: "Inbox", path: "/inbox", heading: "Inbox", from: "/", link: section("Inbox") },
    { place: "Notecards", path: "/notecards", heading: "Notecards", from: "/", link: section("Notecards") },
    { place: "Essays", path: "/essays", heading: "Essays", from: "/", link: section("Essays") },
    { place: "Ideas", path: piece, heading: "Ideas", from: `${piece}/write`, link: step("Ideas") },
    { place: "Gather", path: `${piece}/gather`, heading: "Gather", from: piece, link: step("Gather") },
    { place: "Arrange", path: `${piece}/arrange`, heading: "Arrange", from: piece, link: step("Arrange") },
    { place: "Write", path: `${piece}/write`, heading: "Write", from: piece, link: step("Write") },
    { place: "Import", path: "/import", heading: "Import notes", from: "/", link: menu("Import notes") },
    { place: "Export", path: "/export", heading: "Export notes", from: "/", link: menu("Export notes") },
  ];
}

/** Opens what holds the link: the sheet on a phone, and the workspace menu for Import and Export. */
async function reveal(page: Page, stop: Stop, onPhone: boolean) {
  const inSidebar = !["Ideas", "Gather", "Arrange", "Write"].includes(stop.place);
  if (onPhone && inSidebar) await page.getByRole("button", { name: "Toggle sidebar" }).click();
  if (stop.place === "Import" || stop.place === "Export") {
    await page.getByRole("button", { name: /workspace menu$/ }).click();
  }
  await expect(stop.link(page)).toBeVisible();
  // The menu's links prefetch once they are on screen.
  await page.waitForLoadState("networkidle");
}


/** Each link's click times, five tries a page, on a page of its own so the phone's slowed CPU stays on it. */
async function navigationTimes(page: Page, world: World, width: "desktop" | "phone") {
  await page.setViewportSize(width === "phone" ? phone : desktop);
  if (width === "phone") await slowCpu(page.context(), page);
  const times = new Map<budget.Place, number[]>();
  for (let i = 0; i < tries; i++) {
    for (const stop of stops(world)) {
      await page.goto(stop.from);
      await settle(page);
      await reveal(page, stop, width === "phone");
      times.set(stop.place, [...(times.get(stop.place) ?? []), await timeToFrame(stop.link(page), stop.path, stop.heading)]);
    }
  }
  const took = medians(times);
  report(`navigation, ${width}`, took);
  return Object.entries(took).filter(([place, ms]) => ms > budget.navigation[width][place as budget.Place]);
}

/**
 * Each page's load, five tries a page: from the first byte, when the frame is on
 * screen with something in the page's place (its placeholder or its heading),
 * when the heading is, and whether any placeholder pulses.
 */
async function firstLoadTimes(page: Page, world: World, width: "desktop" | "phone") {
  await page.setViewportSize(width === "phone" ? phone : desktop);
  if (width === "phone") await slowCpu(page.context(), page);
  await page.addInitScript(() => {
    const marks: { frame?: number; heading?: number; pulsing?: string } = {};
    Object.assign(window, { speedMarks: marks });
    const visible = (selector: string) => [...document.querySelectorAll(selector)].some((element) => element.checkVisibility());
    const look = () => {
      const heading = visible("main h1");
      if (marks.heading === undefined && heading) marks.heading = performance.now();
      if (marks.frame === undefined && visible('button[aria-label="Toggle sidebar"]') && (heading || visible('main [aria-busy="true"]'))) {
        marks.frame = performance.now();
      }
      for (const placeholder of document.querySelectorAll<HTMLElement>('[data-slot="skeleton"]')) {
        if (placeholder.checkVisibility() && getComputedStyle(placeholder).animationName !== "none") {
          marks.pulsing ??= placeholder.className;
        }
      }
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true });
  });

  const times = new Map<budget.Place, number[]>();
  const headingTimes = new Map<budget.Place, number[]>();
  for (let i = 0; i < tries; i++) {
    for (const stop of stops(world)) {
      await page.goto(stop.path);
      await expect(page.locator("main h1").filter({ visible: true }).first()).toBeAttached();
      const { frame, heading, pulsing, firstByte } = await page.evaluate(() => {
        const marks = (window as unknown as { speedMarks: { frame?: number; heading?: number; pulsing?: string } }).speedMarks;
        const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
        return {
          frame: marks.frame ?? Infinity,
          heading: marks.heading ?? Infinity,
          pulsing: marks.pulsing,
          firstByte: navigation.responseStart,
        };
      });
      times.set(stop.place, [...(times.get(stop.place) ?? []), frame - firstByte]);
      headingTimes.set(stop.place, [...(headingTimes.get(stop.place) ?? []), heading - firstByte]);
      expect(pulsing, `a placeholder pulses on ${stop.place}, ${width}`).toBeUndefined();
    }
  }
  // The heading on a page load waits for the writer's session; noted, with no budget yet (decision 0017).
  report(`first load heading, ${width}`, medians(headingTimes));
  const took = medians(times);
  report(`first load, ${width}`, took);
  return Object.entries(took).filter(([, ms]) => ms > budget.firstLoadCeiling[width]);
}

test("S1 every click in the sidebar, the step bar and the workspace menu shows the new page's frame and heading within budget, and every page's first bytes carry the frame and a still placeholder, on a desktop and a phone", async ({
  page,
  context,
  signedIn,
  baseURL,
}) => {
  test.setTimeout(4 * longTest);
  const world = await seedWorld(signedIn.id);

  for (const stop of stops(world)) {
    const html = await firstChunk(page, new URL(stop.path, baseURL));
    expect(html, `the frame in ${stop.place}'s first bytes`).toContain('aria-label="Toggle sidebar"');
    expect(html, `a placeholder or heading in ${stop.place}'s first bytes`).toMatch(/<main[^]*(aria-busy="true"|<h1)/);
    for (const words of [world.claim, world.noteTitle, "First point"]) {
      expect(html, `${stop.place}'s first bytes waited for the writer's session`).not.toContain(words);
    }
  }

  const over: Record<string, [string, number][]> = {};
  for (const width of ["desktop", "phone"] as const) {
    // A page of its own for each, so the phone's slowed CPU and the load probe stay on it.
    const clicks = await context.newPage();
    over[`navigation, ${width}`] = await navigationTimes(clicks, world, width);
    await clicks.close();
    const loads = await context.newPage();
    over[`first load, ${width}`] = await firstLoadTimes(loads, world, width);
    await loads.close();
  }
  expect(over, "over budget, or frames later than the ceiling after the first byte").toEqual({
    "navigation, desktop": [],
    "first load, desktop": [],
    "navigation, phone": [],
    "first load, phone": [],
  });
});


/** Fails every save, upload and server action on its way, as a dropped connection does, so each is sent again. */
async function dropSaves(page: Page) {
  await page.route("**/*", (route) => (route.request().method() === "GET" ? route.continue() : route.abort()));
}

const retryingStatus = (page: Page) => page.getByRole("status").filter({ hasText: "Not saved yet. Retrying." });

/** Makes one change on Gather or Arrange that has to be saved. */
async function change(page: Page, step: "Gather" | "Arrange", nth = 0) {
  if (step === "Gather") {
    await page.getByRole("list", { name: "Under the ticked tags" }).getByRole("button", { name: /^Add / }).nth(nth).click();
  } else {
    await page.getByRole("region", { name: "Tray" }).getByRole("button", { name: "Place Second point on the board" }).click();
  }
}

/** Opens Gather or Arrange with nothing left loading, and on Gather a tag ticked so there are notes to add. */
async function open(page: Page, piece: string, step: "Gather" | "Arrange") {
  await page.unrouteAll();
  await page.goto(`${piece}/${step.toLowerCase()}`);
  await settle(page);
  if (step === "Gather") {
    await page.getByRole("region", { name: "Tags" }).getByRole("checkbox", { name: /^craft\b/ }).check();
    await expect(page.getByRole("list", { name: "Under the ticked tags" }).getByRole("button", { name: /^Add / }).first()).toBeVisible();
    await settle(page);
  }
}

// A save being sent again runs outside React's transitions, so it never holds
// a click elsewhere (decision 0017). Each try makes one change on the step with
// saves failing, waits through a retry, then times a click away. Then, with
// two changes retrying, the network comes back and the message stays until
// both have landed.
test("S2 while a save on Gather or Arrange is being sent again, the sidebar and the step bar show the new page's frame and heading within budget, and the retrying message stays until every save has landed", async ({
  page,
  signedIn,
}) => {
  test.setTimeout(2 * longTest);
  const world = await seedWorld(signedIn.id);
  await page.setViewportSize(desktop);
  const piece = `/pieces/${world.pieceId}`;

  const over: Record<string, [string, number][]> = {};
  for (const step of ["Gather", "Arrange"] as const) {
    const away = stops(world).filter((stop) => stop.place === "Notecards" || stop.place === (step === "Gather" ? "Ideas" : "Write"));
    const times = new Map<budget.Place, number[]>();
    for (let i = 0; i < tries; i++) {
      for (const stop of away) {
        await open(page, piece, step);
        await dropSaves(page);
        await change(page, step);
        await expect(retryingStatus(page)).toBeVisible();
        // Past the first retry, so the save is mid-wait when the click comes.
        await page.waitForTimeout(2500);
        await expect(retryingStatus(page)).toBeVisible();
        times.set(stop.place, [...(times.get(stop.place) ?? []), await timeToFrame(stop.link(page), stop.path, stop.heading)]);
      }
    }
    const took = medians(times);
    report(`navigation while a save on ${step} retries, desktop`, took);
    over[step] = Object.entries(took).filter(([place, ms]) => ms > budget.navigation.desktop[place as budget.Place]);
  }
  expect(over, "over budget while a save retries").toEqual({ Gather: [], Arrange: [] });

  const before = (await pieceOf(world.pieceId)).notes.length;
  await open(page, piece, "Gather");
  await dropSaves(page);
  await change(page, "Gather", 0);
  await change(page, "Gather", 1);
  await expect(retryingStatus(page)).toBeVisible();
  await page.waitForTimeout(2500);
  await page.unrouteAll();
  await expect.poll(async () => (await pieceOf(world.pieceId)).notes.length, { timeout: 40_000 }).toBe(before + 2);
  await expect(retryingStatus(page)).toHaveCount(0, { timeout: 5_000 });

  await open(page, piece, "Arrange");
  await dropSaves(page);
  await change(page, "Arrange");
  await expect(retryingStatus(page)).toBeVisible();
  await page.waitForTimeout(2500);
  await page.unrouteAll();
  await expect.poll(async () => Object.keys((await boardOf(world.pieceId)).cards).sort(), { timeout: 40_000 }).toEqual([
    "First point",
    "Second point",
  ]);
  await expect(retryingStatus(page)).toHaveCount(0, { timeout: 5_000 });
});

/** Holds every save, upload and server action back a second, as a slow connection would. */
async function holdSaves(page: Page) {
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "GET") await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue().catch(() => {});
  });
}

/** Runs `act` on the element in the page; returns ms until `check` holds, Infinity after 5 s. */
async function timeTo<A>(target: Locator, act: string, check: string, arg?: A) {
  return target.evaluate(
    async (element, { act, check, arg }) => {
      const run = new Function("element", "arg", act);
      const done = new Function("element", "arg", `return (${check});`);
      const start = performance.now();
      run(element, arg);
      while (!done(element, arg)) {
        if (performance.now() - start > 5000) return Infinity;
        await new Promise(requestAnimationFrame);
      }
      return performance.now() - start;
    },
    { act, check, arg },
  );
}

/** Every button on the page that is disabled, by its name. */
async function disabledButtons(page: Page) {
  return page
    .locator("main button:disabled")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent?.trim()));
}


// How many keys are typed into each field, and the share of them that must be within budget.
const keystrokes = 60;
const keystrokeShare = 0.9;

/**
 * The 90th percentile of the keystrokes, each from key to the frame that shows
 * it, while typing into `field`: one slow frame from the machine in sixty does
 * not fail the suite, a field that lags on most keys does. Event Timing reports
 * only what takes 16 ms or more, so a key it does not report counts as 0.
 */
async function keystrokeP90(page: Page, field: Locator) {
  await field.click();
  await page.keyboard.press("End");
  await page.evaluate(() => {
    // The longest event of each key press: its keydown, input and keyup share one interaction.
    const longest = new Map<number, number>();
    Object.assign(window, { keystrokes: longest });
    new PerformanceObserver((list) => {
      // TypeScript's DOM types do not have Event Timing's interactionId yet.
      for (const entry of list.getEntries() as (PerformanceEventTiming & { interactionId: number })[]) {
        if (!entry.interactionId) continue;
        longest.set(entry.interactionId, Math.max(longest.get(entry.interactionId) ?? 0, entry.duration));
      }
    }).observe({ type: "event", durationThreshold: 16 } as PerformanceObserverInit);
  });
  const text = " and the writer keeps going on, word by word, to the end".padEnd(keystrokes, ".");
  await page.keyboard.type(text, { delay: 60 });
  await page.waitForTimeout(500);
  const reported = await page.evaluate(() => [...(window as unknown as { keystrokes: Map<number, number> }).keystrokes.values()]);
  const all = [...reported, ...Array<number>(Math.max(0, keystrokes - reported.length)).fill(0)].sort((x, y) => x - y);
  return all[Math.ceil(all.length * keystrokeShare) - 1];
}


test("S3 with every save held back a second, each change shows within budget and no button waits on the server, and a keystroke shows in its own frame in Write with a long piece, in Ideas and in search, with the CPU slowed four times", async ({
  page,
  context,
  signedIn,
}) => {
  test.setTimeout(longTest);
  const world = await seedWorld(signedIn.id);
  const piece = `/pieces/${world.pieceId}`;

  // Ideas: a new idea is a real row at once, editable, with its buttons live.
  await page.goto(piece);
  await settle(page);
  await holdSaves(page);
  const newIdea = page.getByRole("textbox", { name: "New idea" });
  await newIdea.fill("Third point");
  const added = await timeTo(
    newIdea,
    `element.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));`,
    `(() => { const field = document.querySelector('input[aria-label="Idea 3"]');
      const remove = document.querySelector('button[aria-label="Remove idea 3"]');
      return field && field.value === "Third point" && !field.readOnly && remove && !remove.disabled; })()`,
  );
  report("action", { "add an idea": Math.round(added) });
  expect(added, "add an idea").toBeLessThanOrEqual(budget.action["add an idea"]);
  expect(await disabledButtons(page)).toEqual(["Move idea 1 up", "Move idea 3 down"]);
  await page.unrouteAll({ behavior: "wait" });

  // Gather: ticking a tag lists the notes under it at once, and Add says Added at once.
  await page.goto(`${piece}/gather`);
  await settle(page);
  await holdSaves(page);
  const ticked = await timeTo(
    page.getByRole("checkbox", { name: /^craft\b/ }),
    "element.click();",
    `document.querySelectorAll('[aria-label="Under the ticked tags"] li').length === 6 &&
      ![...document.querySelectorAll('[aria-label="Under the ticked tags"] button')].some((button) => button.disabled)`,
  );
  report("action", { "tick a tag in Gather": Math.round(ticked) });
  expect(ticked, "tick a tag in Gather").toBeLessThanOrEqual(budget.action["tick a tag in Gather"]);
  const addButton = page.getByRole("button", { name: "Add Speed note 2" });
  const gathered = await timeTo(
    addButton,
    "element.click();",
    `[...document.querySelectorAll('[aria-label="Under the ticked tags"] li')].some((li) => /Speed note 2(?!\\d)/.test(li.textContent) && /Added/.test(li.textContent))`,
  );
  report("action", { "add a note in Gather": Math.round(gathered) });
  expect(gathered, "add a note in Gather").toBeLessThanOrEqual(budget.action["add a note in Gather"]);
  expect(await disabledButtons(page)).toEqual([]);
  await page.unrouteAll({ behavior: "wait" });

  // Arrange: a card placed from the tray is on the board at once, and the tray stays live.
  await page.goto(`${piece}/arrange`);
  await settle(page);
  await holdSaves(page);
  const placed = await timeTo(
    page.getByRole("button", { name: "Place Second point on the board" }),
    "element.click();",
    `document.querySelectorAll('.react-flow__node').length === 2`,
  );
  report("action", { "place a card from the tray": Math.round(placed) });
  expect(placed, "place a card from the tray").toBeLessThanOrEqual(budget.action["place a card from the tray"]);
  // Draw arrow waits for both ends to be picked, not for the server.
  expect(await disabledButtons(page)).toEqual(["Draw arrow"]);
  await page.unrouteAll({ behavior: "wait" });

  // Starting a piece shows the new piece's frame at once, and nothing is disabled while it is made.
  await page.goto("/pieces/new");
  await settle(page);
  await holdSaves(page);
  await page.getByRole("textbox", { name: "Claim" }).fill("A piece started at speed");
  const started = await timeTo(
    page.getByRole("button", { name: "Start" }),
    "element.click();",
    `[...document.querySelectorAll('nav[aria-label="Steps"]')].some((nav) => nav.checkVisibility() && /Ideas/.test(nav.querySelector('[aria-current="step"]')?.textContent ?? ""))`,
  );
  report("action", { "start a piece": Math.round(started) });
  expect(started, "start a piece").toBeLessThanOrEqual(budget.action["start a piece"]);
  expect(await disabledButtons(page)).toEqual([]);
  await expect(page).toHaveURL(/\/pieces\/[0-9a-f-]{36}$/, { timeout: 10_000 });
  await page.unrouteAll({ behavior: "wait" });

  // Keystrokes, with the CPU slowed four times.
  // 2,100 words in sentences of fourteen, each one Hone can mark.
  const long = Array.from({ length: 150 }, () => "Words a writer keeps putting down to see what they think at the end.").join(" ");

  await page.goto(`${piece}/write`);
  const paragraph = page.getByRole("group", { name: /First point/ }).getByRole("textbox");
  await paragraph.fill(long);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 15_000 });
  await slowCpu(context, page);
  const write = await keystrokeP90(page, paragraph);

  await page.goto(piece);
  await settle(page);
  const ideas = await keystrokeP90(page, page.getByRole("textbox", { name: "New idea" }));

  await page.goto("/notecards");
  await settle(page);
  const search = await keystrokeP90(page, page.getByRole("searchbox", { name: "Search notes" }));

  const took = { "Write, 2,100 words": write, "a new idea": ideas, "Search notes": search };
  report("keystroke", took);
  const over = Object.entries(took).filter(([field, ms]) => ms > budget.keystroke[field as keyof typeof took]);
  expect(over, `keystrokes at the 90th percentile: ${JSON.stringify(took)}`).toEqual([]);
});
