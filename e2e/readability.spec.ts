import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";

import { expect, signedInTest, test } from "./support/accounts";
import { readingStyle, textContrast } from "./support/contrast";
import { seedLinks, seedNotes } from "./support/notes";
import { seedBoard, seedPiece } from "./support/pieces";

// The floors. Every piece of text on every screen meets WCAG AA (4.5:1, or 3:1
// for large text), checked by axe. The text a writer reads and writes at
// length is held to WCAG AAA, 7:1, and set for long reading.
const readingContrast = 7;
const readingSize = 16;
const sideReadingSize = 14;
const readingLeading = 1.5;
const measure = { min: 55, max: 75 };

const themes = ["light", "dark"] as const;
type Theme = (typeof themes)[number];

const body = [
  "Screens scatter attention. Every surface offers another surface, and the eye follows. On paper there is nowhere to go but the next line, so the thought stays long enough to be finished.",
  "Writing by hand is slower, and the slowness is the point.",
].join("\n\n");

async function seedWorkspace(accountId: string) {
  const [paper, slow, open] = await seedNotes(accountId, [
    { title: "Paper beats screens", kind: "idea", body, source: "A notebook", tags: ["attention", "craft"] },
    { title: "Slow is smooth", kind: "quote", body: "Slow is smooth, and smooth is fast.", tags: ["craft"] },
    { title: "Why do drafts go stale?", kind: "question" },
    { title: "Heard on the train", body: "People re-read, they don't re-think.", inInbox: true },
    { title: "", body: "Read this slowly https://example.com/hone-e2e/slow", inInbox: true },
  ]);
  await seedLinks(accountId, [
    [paper, slow],
    [paper, open],
  ]);
  const pieceId = await seedPiece(accountId, {
    claim: "Think on paper first",
    ideas: ["Name the claim", "Show the draft", "A loose thought"],
    notes: [paper],
  });
  await seedBoard(
    pieceId,
    [
      { idea: "Name the claim", x: 0, y: 0 },
      { note: paper, x: 300, y: 200 },
      { idea: "Show the draft", x: 0, y: 400 },
    ],
    [
      [0, 1],
      [1, 2],
    ],
  );
  return { paper, pieceId };
}

type Painted = { theme: string; background: string };

/** Before each page's first frame is painted, note its theme and the page colour behind everything. */
async function watchFirstPaint(page: Page) {
  await page.addInitScript(() => {
    requestAnimationFrame(() => {
      const painted = {
        theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
        background: getComputedStyle(document.documentElement).backgroundColor,
      };
      Object.assign(window, { painted });
    });
  });
}

async function firstPaint(page: Page): Promise<Painted> {
  const handle = await page.waitForFunction(() => (window as unknown as { painted?: Painted }).painted);
  return (await handle.jsonValue())!;
}

function storeTheme(page: Page, theme: Theme) {
  return page.addInitScript((stored) => localStorage.setItem("theme", stored), theme);
}

/**
 * Waits for every animation and transition on screen to finish, so a dialog
 * opening or a button fading in is measured as it settles, not halfway.
 * Endless ones, such as a loading pulse, never finish and are left out.
 */
async function settled(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((animation) => animation.playState !== "running" || animation.effect?.getComputedTiming().endTime === Infinity),
  );
}

/** Every element axe finds under the AA contrast floor, named with its screen. */
async function contrastFailures(page: Page, screen: string): Promise<string[]> {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  return violations.flatMap((violation) =>
    violation.nodes.map((node) => `${screen}: ${node.target.join(" ")}: ${node.failureSummary?.replace(/\s+/g, " ")}`),
  );
}

type Reading = { screen: string; name: string; element: Locator; size?: number; measured?: boolean };

/** What is wrong with how one piece of reading text is set, if anything. */
async function readingFailures({ screen, name, element, size = readingSize, measured }: Reading): Promise<string[]> {
  // A streamed page swaps its server-drawn parts for live ones; read the live one.
  await element.page().waitForLoadState("networkidle");
  await expect(element).toHaveCount(1);
  await settled(element.page());
  const style = await readingStyle(element);
  const where = `${screen}: ${name}`;
  const ratio = textContrast(style.text, style.backgrounds);
  const failures: string[] = [];
  if (ratio < readingContrast) failures.push(`${where}: contrast ${ratio.toFixed(2)}:1, under ${readingContrast}:1`);
  if (style.fontSize < size) failures.push(`${where}: type ${style.fontSize}px, under ${size}px`);
  if (style.lineHeight < readingLeading) {
    failures.push(`${where}: line height ${style.lineHeight.toFixed(2)}, under ${readingLeading}`);
  }
  if (measured && (style.charsPerLine < measure.min || style.charsPerLine > measure.max)) {
    failures.push(`${where}: about ${style.charsPerLine} characters a line, not ${measure.min} to ${measure.max}`);
  }
  if (!measured && style.charsPerLine > measure.max) {
    failures.push(`${where}: about ${style.charsPerLine} characters a line, over ${measure.max}`);
  }
  return failures;
}

/**
 * Whether a long unbroken line wraps inside the open capture, keeping its
 * field and photo button in the dialog. The field is emptied after, so nothing is kept.
 */
async function captureFitFailures(page: Page, screen: string): Promise<string[]> {
  const dialog = page.getByRole("dialog");
  const field = dialog.getByRole("textbox", { name: "New capture" });
  await field.fill(`https://example.com/hone-e2e/${"averylongunbrokenpathsegment".repeat(12)}end`);
  const [dialogBox, fieldBox, photoBox] = await Promise.all(
    [dialog, field, dialog.getByRole("button", { name: "Add a photo" })].map((part) => part.boundingBox()),
  );
  await field.fill("");
  if (!dialogBox || !fieldBox || !photoBox) return [`${screen}: the capture, its field or its photo button is not on the page`];
  const inside = (box: { x: number; width: number }) => box.x >= dialogBox.x && box.x + box.width <= dialogBox.x + dialogBox.width;
  const failures: string[] = [];
  if (!inside(fieldBox)) failures.push(`${screen}: a long line runs out of the capture instead of wrapping`);
  if (!inside(photoBox)) failures.push(`${screen}: a long line pushes the photo button out of the capture`);
  return failures;
}

/** What is wrong with how the note page is laid out: title, then one quiet line, then the words as plain page text. */
async function noteLayoutFailures(page: Page, screen: string): Promise<string[]> {
  const title = page.getByRole("textbox", { name: "Title" });
  const words = page.getByRole("textbox", { name: "Body" });
  const meta = page.getByRole("group", { name: "About this note" });
  const failures: string[] = [];
  if (await page.getByText("Body", { exact: true }).count()) failures.push(`${screen}: the words carry a "Body" label`);
  const [titleBox, wordsBox, metaBox] = await Promise.all([title, words, meta].map((part) => part.boundingBox()));
  if (!titleBox || !wordsBox || !metaBox) return [...failures, `${screen}: title, kind line or words not on the page`];
  if (Math.abs(wordsBox.x - titleBox.x) > 1) failures.push(`${screen}: the words do not start under the title`);
  if (metaBox.y <= titleBox.y || metaBox.y + metaBox.height > wordsBox.y) {
    failures.push(`${screen}: kind, source and date are not between the title and the words`);
  }
  const middles = await Promise.all(
    [meta.getByRole("combobox", { name: "Kind" }), meta.getByRole("textbox", { name: "Source" }), meta.locator("time")].map(
      async (part) => {
        const box = await part.boundingBox();
        return box ? box.y + box.height / 2 : Infinity;
      },
    ),
  );
  if (Math.max(...middles) - Math.min(...middles) >= 8) failures.push(`${screen}: kind, source and date are not on one line`);
  const look = await words.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      border: style.borderTopWidth,
      background: style.backgroundColor,
      scrolls: element.scrollHeight > element.clientHeight + 1,
    };
  });
  if (look.border !== "0px" || look.background !== "rgba(0, 0, 0, 0)") failures.push(`${screen}: the words sit in a box`);
  if (look.scrolls) failures.push(`${screen}: the words scroll inside their field`);
  return failures;
}

signedInTest("A18 every screen keeps its text readable, paints in the stored theme from the first frame and logs no hydration or console error, in light and dark, on a laptop and a phone", async ({
  page,
  signedIn,
}) => {
  // Every screen, twice over, in two themes and two sizes.
  test.setTimeout(240_000);
  const { paper, pieceId } = await seedWorkspace(signedIn.id);
  // The device prefers the other theme, so a page that ignored the stored one would show it.
  await watchFirstPaint(page);
  const failures: string[] = [];
  // A hydration mismatch, or any other error, is logged to the console (issue #69).
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${page.url()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
  // Every page loaded once, its heading on screen and nothing left loading.
  const visit = async (path: string) => {
    await page.goto(path);
    await expect(page.locator("main h1").first(), path).toBeAttached();
    await page.waitForLoadState("networkidle");
  };
  for (const theme of themes) {
    await page.emulateMedia({ colorScheme: theme === "dark" ? "light" : "dark" });
    await storeTheme(page, theme);
    // A laptop screen, with the sidebar open and the write page's three columns.
    await page.setViewportSize({ width: 1440, height: 900 });
    const check = async (screen: string, ready: Locator) => {
      await expect(ready, `${screen} loads`).toBeVisible();
      failures.push(...(await contrastFailures(page, screen)));
    };

    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
    // Painted in the stored theme from the first frame, not switched after it.
    expect(await firstPaint(page)).toEqual({
      theme,
      background: await page.locator("html").evaluate((html) => getComputedStyle(html).backgroundColor),
    });
    await check("home", page.getByRole("region", { name: "Continue" }));
    await page.getByRole("button", { name: /workspace menu/ }).click();
    await page.getByRole("menuitem", { name: "Members" }).click();
    await check("workspace menu", page.getByRole("menu").filter({ hasText: "Owner" }));
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.goto("/inbox");
    const inbox = page.getByRole("table", { name: "Inbox" });
    await check("inbox", inbox.getByRole("link", { name: /example\.com/ }));
    await page.getByRole("main").getByRole("button", { name: "Add", exact: true }).click();
    await check("inbox, the capture open", page.getByRole("textbox", { name: "New capture" }));
    failures.push(
      ...(await readingFailures({ screen: "inbox", name: "capture", element: page.getByRole("textbox", { name: "New capture" }) })),
    );
    failures.push(...(await captureFitFailures(page, "inbox, the capture open")));
    await page.keyboard.press("Escape");
    await inbox.getByRole("link", { name: "Heard on the train" }).click();
    await page.getByRole("textbox", { name: "Capture", exact: true }).click();
    await check("an inbox item opened", page.getByRole("group", { name: "File as" }));
    await page.goto("/notecards");
    await check("notecards", page.getByRole("link", { name: /Slow is smooth/ }));
    await page.goto("/essays");
    await check("essays", page.getByRole("main").getByRole("link", { name: /Think on paper first/ }));

    await page.goto(`/notes/${paper}`);
    await check("note", page.getByRole("region", { name: "Stepping stones" }).getByRole("link").first());
    failures.push(
      ...(await readingFailures({ screen: "note", name: "body", element: page.getByLabel("Body"), measured: true })),
    );
    failures.push(...(await noteLayoutFailures(page, "note")));
    await page.getByRole("button", { name: "Note actions" }).click();
    await check("note actions menu", page.getByRole("menu"));
    await page.keyboard.press("Escape");

    await page.goto(`/pieces/${pieceId}`);
    await check("ideas", page.getByRole("region", { name: "Ideas" }));
    await page.goto(`/pieces/${pieceId}/gather`);
    await check("gather", page.getByRole("list", { name: "Gathered", exact: true }));
    await page.goto(`/pieces/${pieceId}/arrange`);
    await check("arrange", page.getByText("Name the claim").first());

    await page.goto(`/pieces/${pieceId}/write`);
    const pageText = page.getByRole("region", { name: "The page" }).getByRole("textbox");
    await pageText.first().fill("Naming the claim turns a feeling into a sentence I can test. Until then I am circling.");
    // "Another try" turns on once the sentence registers; measure it on.
    await expect(page.getByRole("button", { name: /Another try/ })).toBeEnabled();
    await check("write", pageText.first());
    failures.push(
      ...(await readingFailures({ screen: "write", name: "the page", element: pageText.first(), measured: true })),
    );
    const card = page.getByRole("complementary", { name: "This point" });
    await pageText.nth(1).focus();
    await expect(card.getByRole("article", { name: "Note: Paper beats screens" })).toBeVisible();
    failures.push(
      ...(await readingFailures({
        screen: "write",
        name: "the note's body beside the page",
        element: card.getByText("Screens scatter attention.", { exact: false }),
        size: sideReadingSize,
      })),
    );

    await pageText.first().focus();
    await pageText.first().press("Home");
    await pageText.first().press("Control+Enter");
    const tries = page.getByRole("region", { name: "Tries at this sentence" });
    // Each theme writes a try of its own, so each is found once.
    const attempt = `A claim turns a feeling into a sentence, in ${theme}.`;
    await tries.getByRole("textbox").fill(attempt);
    await tries.getByRole("textbox").press("Enter");
    await check("tries box", tries.getByText(attempt));
    failures.push(
      ...(await readingFailures({
        screen: "tries box",
        name: "a try",
        element: tries.getByText(attempt),
      })),
      ...(await readingFailures({ screen: "tries box", name: "the new try", element: tries.getByRole("textbox") })),
    );

    await page.goto("/import");
    await check("import", page.getByRole("heading").first());
    await page.goto("/export");
    await check("export", page.getByRole("heading").first());
    await visit("/pieces/new");

  
    // A phone.
    await page.setViewportSize({ width: 390, height: 844 });
    const noSideways = async (screen: string) => {
      const [scroll, width] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.clientWidth,
      ]);
      if (scroll > width) failures.push(`${screen}: scrolls sideways, ${scroll}px wide on a ${width}px screen`);
    };

    await page.goto("/");
    await expect(page.getByRole("region", { name: "Continue" })).toBeVisible();
    failures.push(...(await contrastFailures(page, "home on a phone")));
    await noSideways("home on a phone");

    await page.goto("/inbox?new");
    const capture = page.getByRole("textbox", { name: "New capture" });
    await expect(capture).toBeVisible();
    failures.push(...(await contrastFailures(page, "inbox on a phone")));
    failures.push(...(await readingFailures({ screen: "inbox on a phone", name: "capture", element: capture })));
    failures.push(...(await captureFitFailures(page, "inbox on a phone")));
    await noSideways("inbox on a phone");

    await page.goto(`/notes/${paper}`);
    // readingFailures waits for the streamed page to settle on its live parts.
    failures.push(...(await readingFailures({ screen: "note on a phone", name: "body", element: page.getByLabel("Body") })));
    failures.push(...(await noteLayoutFailures(page, "note on a phone")));
    // The words start on the first screen.
    const phoneWords = await page.getByLabel("Body").boundingBox();
    if (!phoneWords || phoneWords.y >= 844 - 48) failures.push("note on a phone: the words start below the first screen");
    await noSideways("note on a phone");

    await page.goto(`/pieces/${pieceId}/write`);
    const phoneText = page.getByRole("region", { name: "The page" }).getByRole("textbox").first();
    await phoneText.fill("Naming the claim turns a feeling into a sentence I can test.");
    failures.push(...(await readingFailures({ screen: "write on a phone", name: "the page", element: phoneText })));
    await noSideways("write on a phone");

    // The pages above are checked closely; every other one is loaded on a phone too.
    for (const path of ["/notecards", "/essays", `/pieces/${pieceId}`, `/pieces/${pieceId}/gather`, `/pieces/${pieceId}/arrange`, "/import", "/export", "/pieces/new"]) {
      await visit(path);
    }

    }
  expect(failures, failures.join("\n")).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("A19 the sign-in and sign-up pages keep their text readable in both themes, and paint in the stored one from the first frame", async ({
  page,
}) => {
  const failures: string[] = [];
  for (const theme of themes) {
    await page.emulateMedia({ colorScheme: theme });
    for (const screen of ["sign-in", "sign-up"]) {
      await page.goto(`/${screen}`);
      await expect(page.getByLabel("Email")).toBeVisible();
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
      failures.push(...(await contrastFailures(page, `${screen} (${theme})`)));
    }
  }
  expect(failures, failures.join("\n")).toEqual([]);

  // A theme chosen on this device holds on the signed-out pages too, whatever the device prefers.
  await watchFirstPaint(page);
  await page.emulateMedia({ colorScheme: "light" });
  await storeTheme(page, "dark");
  await page.goto("/sign-in");
  expect((await firstPaint(page)).theme).toBe("dark");
  // System on a dark device is dark from the first frame too.
  await page.addInitScript(() => localStorage.setItem("theme", "system"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/sign-up");
  expect((await firstPaint(page)).theme).toBe("dark");
});
