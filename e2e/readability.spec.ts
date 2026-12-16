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

for (const theme of themes) {
  signedInTest(`every screen keeps its text readable in the ${theme} theme`, async ({ page, signedIn }) => {
    const { paper, pieceId } = await seedWorkspace(signedIn.id);
    await storeTheme(page, theme);
    // A laptop screen, with the sidebar open and the write page's three columns.
    await page.setViewportSize({ width: 1440, height: 900 });
    const failures: string[] = [];
    const check = async (screen: string, ready: Locator) => {
      await expect(ready, `${screen} loads`).toBeVisible();
      failures.push(...(await contrastFailures(page, screen)));
    };

    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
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
    await page.getByRole("button", { name: "Delete note" }).click();
    await check("delete note dialog", page.getByRole("alertdialog"));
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
    await tries.getByRole("textbox").fill("A claim turns a feeling into a sentence.");
    await tries.getByRole("textbox").press("Enter");
    await check("tries box", tries.getByText("A claim turns a feeling into a sentence."));
    failures.push(
      ...(await readingFailures({
        screen: "tries box",
        name: "a try",
        element: tries.getByText("A claim turns a feeling into a sentence."),
      })),
      ...(await readingFailures({ screen: "tries box", name: "the new try", element: tries.getByRole("textbox") })),
    );

    await page.goto("/import");
    await check("import", page.getByRole("heading").first());
    await page.goto("/export");
    await check("export", page.getByRole("heading").first());

    expect(failures, failures.join("\n")).toEqual([]);
  });

  signedInTest(`notes and the page read well on a phone in the ${theme} theme`, async ({ page, signedIn }) => {
    const { paper, pieceId } = await seedWorkspace(signedIn.id);
    await storeTheme(page, theme);
    await page.setViewportSize({ width: 390, height: 844 });
    const failures: string[] = [];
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
    await expect(capture).toBeFocused();
    failures.push(...(await contrastFailures(page, "inbox on a phone")));
    failures.push(...(await readingFailures({ screen: "inbox on a phone", name: "capture", element: capture })));
    await noSideways("inbox on a phone");

    await page.goto(`/notes/${paper}`);
    await expect(page.getByLabel("Body")).toBeVisible();
    failures.push(...(await readingFailures({ screen: "note on a phone", name: "body", element: page.getByLabel("Body") })));
    await noSideways("note on a phone");

    await page.goto(`/pieces/${pieceId}/write`);
    const pageText = page.getByRole("region", { name: "The page" }).getByRole("textbox").first();
    await pageText.fill("Naming the claim turns a feeling into a sentence I can test.");
    failures.push(...(await readingFailures({ screen: "write on a phone", name: "the page", element: pageText })));
    await noSideways("write on a phone");

    expect(failures, failures.join("\n")).toEqual([]);
  });
}

test("the sign-in and sign-up pages keep their text readable in both themes", async ({ page }) => {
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
});
