import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";

import { expect, signedInTest, test } from "./support/accounts";
import { readingStyle, textContrast } from "./support/contrast";
import { isLiveEditor, markdownOf } from "./support/editor";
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
  // Asides make the tag lists long, with the note's own tags far down them.
  const asides = Array.from({ length: 29 }, (_, index) => `aside ${index + 10}`);
  const [paper, slow, open] = await seedNotes(accountId, [
    { title: "Paper beats screens", kind: "idea", body, source: "A notebook", tags: ["attention", "craft"] },
    { title: "Slow is smooth", kind: "quote", body: "Slow is smooth, and smooth is fast.", tags: ["craft"] },
    { title: "Why do drafts go stale?", kind: "question" },
    { title: "Heard on the train", body: "People re-read, they don't re-think.", inInbox: true },
    { title: "", body: "Read this slowly https://example.com/hone-e2e/slow", inInbox: true },
    { title: "Asides", kind: "idea", tags: asides },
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
 * Whether the open capture is big enough to write in (near the whole height
 * of a phone; a roomy dialog with a tall field on a computer), its photo
 * button is labelled and big enough to tap, and a long unbroken line wraps
 * inside it. The field is emptied after, so nothing is kept.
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
  const screenSize = page.viewportSize()!;
  const phone = screenSize.width < 768;
  if (phone && dialogBox.height < screenSize.height * 0.85) {
    failures.push(`${screen}: the capture opens ${Math.round(dialogBox.height)}px tall, under 85% of the screen`);
  }
  if (!phone && (dialogBox.width < 576 || fieldBox.height < 240)) {
    failures.push(`${screen}: the capture is ${Math.round(dialogBox.width)}px wide with a ${Math.round(fieldBox.height)}px field, under 576 and 240`);
  }
  if (phone && photoBox.height < 44) failures.push(`${screen}: the photo button is ${photoBox.height}px tall, under 44`);
  const photoLabel = await dialog.getByRole("button", { name: "Add a photo" }).innerText();
  if (photoLabel.trim() !== "Add a photo") failures.push(`${screen}: the photo button shows no label`);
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
    [meta.getByRole("combobox", { name: "Kind" }), meta.getByRole("combobox", { name: "Source" }), meta.locator("time")].map(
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

/**
 * The formatting toolbar and the block list in a note's words or a paragraph
 * of the write page (decisions 0022 and 0023): labelled in order, at the sizes
 * written down there (a 36px bar of 28px buttons and a 224px list of 32px rows
 * on a computer; 44px to a finger on a phone, the bar above the keyboard) and
 * readable. On a computer, a selection on the first line puts the bar under
 * it, off what sits over the field (`over`, named `overName`). What is typed
 * to open them is undone, so the words are left as they were.
 */
async function formattingFailures(
  page: Page,
  screen: string,
  words = page.getByRole("textbox", { name: "Body" }),
  over = page.getByRole("group", { name: "About this note" }),
  overName = "the kind and source row",
): Promise<string[]> {
  await expect.poll(() => isLiveEditor(words)).toBe(true);
  const phone = page.viewportSize()!.width < 768;
  const keyboardLine = page.viewportSize()!.height - 336;
  const failures: string[] = [];
  const before = await markdownOf(words);
  const size = (part: Locator) => part.evaluateAll((all) => all.map((element) => element.getBoundingClientRect().toJSON() as DOMRect));

  await words.focus();
  if (phone) {
    // A phone's keyboard, 336px tall, as the browser reports it: a shorter visual viewport.
    await page.evaluate((height) => {
      Object.defineProperty(window.visualViewport, "height", { configurable: true, get: () => height });
      window.visualViewport!.dispatchEvent(new Event("resize"));
    }, keyboardLine);
  }
  await page.keyboard.press("ControlOrMeta+Home");
  for (let key = 0; key < "Screens".length; key++) await page.keyboard.press("Shift+ArrowRight");
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  await expect(bar).toBeVisible();
  await settled(page);
  const labels = await bar.getByRole("button").evaluateAll((all) => all.map((button) => button.getAttribute("aria-label")));
  if (labels.join(", ") !== "Bold, Italic, Link, Heading, List, Quote") failures.push(`${screen}: the toolbar offers ${labels.join(", ")}`);
  const button = phone ? 44 : 28;
  for (const box of await size(bar.getByRole("button"))) {
    if (box.width !== button || box.height !== button) failures.push(`${screen}: a toolbar button is ${box.width}x${box.height}px, not ${button}`);
  }
  const [barBox] = await size(bar);
  if (!phone && barBox.height !== 36) failures.push(`${screen}: the toolbar is ${barBox.height}px tall, not 36`);
  if (phone && (barBox.bottom > keyboardLine + 1 || barBox.bottom < keyboardLine - 1)) {
    failures.push(`${screen}: the toolbar ends at ${barBox.bottom}px, not on the keyboard at ${keyboardLine}`);
  }
  if (!phone) {
    // A selection on the first line has no room above it in the field: the bar goes under it, off the kind and source row.
    const [about] = await size(over);
    const first = await page.evaluate(() => window.getSelection()!.getRangeAt(0).getBoundingClientRect().toJSON() as DOMRect);
    if (barBox.top < first.bottom) failures.push(`${screen}: the toolbar is not under a selection on the first line`);
    if (barBox.top < about.bottom && barBox.bottom > about.top) failures.push(`${screen}: the toolbar covers ${overName}`);
  }
  failures.push(...(await contrastFailures(page, `${screen}, the formatting toolbar`)));

  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const blocks = phone ? page.getByRole("dialog", { name: "Blocks" }) : page.getByRole("listbox", { name: "Blocks" });
  await expect(blocks).toBeVisible();
  await settled(page);
  const rows = phone ? blocks.getByRole("button") : blocks.getByRole("option");
  const names = (await rows.allInnerTexts()).map((row) => row.split("\n")[0].trim());
  if (names.join(", ") !== "Heading, List, Checklist, Quote, Code") failures.push(`${screen}: the block list offers ${names.join(", ")}`);
  for (const box of await size(rows)) {
    if (box.height !== (phone ? 44 : 32)) failures.push(`${screen}: a block row is ${box.height}px tall, not ${phone ? 44 : 32}`);
  }
  if (!phone && (await size(blocks))[0].width !== 224) failures.push(`${screen}: the block list is not 224px wide`);
  failures.push(...(await contrastFailures(page, `${screen}, the block list`)));
  await page.keyboard.press("Escape");
  await expect(blocks).toBeHidden();

  // Lists: a wrapped item's lines hang under its words, each level sits in by
  // a clear step, and a task's box, named by its words, takes a 44px tap on a phone.
  const long = "a list item long enough to wrap onto a second line and a third, so its wrapped lines show where they start";
  await page.keyboard.insertText(`\n\n- ${long}\n  - ${long}\n\n1. ${long}\n\n- [ ] Name the claim ${long}\n- Under the task`);
  await page.keyboard.press("ControlOrMeta+Home");
  const lists = await words.evaluate((element) =>
    [...element.querySelectorAll<HTMLElement>(".cm-list-line")].map((line) => {
      const marker = line.querySelector(".cm-list-marker")!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(line);
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
      const wrapped = rects.filter((rect) => rect.top >= rects[0].bottom - 1);
      // Where the bullet, the number's point or the box ends, for the gap before the words.
      const mark = line.querySelector(".cm-list-marker")!;
      const box = mark.querySelector("input");
      let inkRight = box?.getBoundingClientRect().right ?? 0;
      if (!box) {
        const glyphs = document.createRange();
        const text = mark.firstChild!;
        glyphs.setStart(text, 0);
        glyphs.setEnd(text, text.textContent!.trimEnd().length);
        inkRight = glyphs.getBoundingClientRect().right;
      }
      return {
        markerLeft: marker.left,
        textStart: marker.right,
        gap: marker.right - inkRight,
        top: line.getBoundingClientRect().top,
        wrapLeft: wrapped.length ? Math.min(...wrapped.map((rect) => rect.left)) : null,
      };
    }),
  );
  if (lists.length !== 5) failures.push(`${screen}: ${lists.length} list lines drawn, not 5`);
  const gaps = lists.map((item) => Math.round(item.gap));
  if (Math.max(...gaps) - Math.min(...gaps) > 2) failures.push(`${screen}: the gaps after a bullet, a number and a box are ${gaps.join(", ")}px, not alike`);
  for (const [index, item] of lists.slice(0, 4).entries()) {
    if (item.wrapLeft === null) failures.push(`${screen}: list item ${index + 1} did not wrap`);
    else if (Math.abs(item.wrapLeft - item.textStart) > 1) failures.push(`${screen}: list item ${index + 1} wraps to ${item.wrapLeft}px, not under its words at ${item.textStart}px`);
  }
  if (lists.length > 1 && lists[1].markerLeft - lists[0].markerLeft < 20) {
    failures.push(`${screen}: a nested item sits in ${lists[1].markerLeft - lists[0].markerLeft}px, under 20`);
  }
  const task = words.getByRole("checkbox", { name: `Name the claim ${long}` });
  if ((await task.count()) !== 1) failures.push(`${screen}: the task's box is not named by its words`);
  else if (phone) {
    const hit = await task.evaluate((box) => {
      const area = getComputedStyle(box.parentElement!, "::after");
      return [area.width, area.height, getComputedStyle(box.parentElement!).lineHeight];
    });
    if (hit[0] !== "44px" || hit[1] !== hit[2]) failures.push(`${screen}: the task's tap area is ${hit[0]} by ${hit[1]}, not 44px by its row's ${hit[2]}`);
    // A tap on the top of the first letter of the line under the task is that line's, not the task's.
    const under = lists[4];
    await page.mouse.click(under.textStart + 2, under.top + 2);
    if (!(await markdownOf(words)).includes("- [ ] Name the claim")) failures.push(`${screen}: a tap on the line under a task ticked the task`);
  }

  for (let undo = 0; undo < 10 && (await markdownOf(words)) !== before; undo++) await page.keyboard.press("ControlOrMeta+z");
  if ((await markdownOf(words)) !== before) failures.push(`${screen}: undo did not bring the words back as they were`);
  if (phone) {
    await page.evaluate(() => {
      delete (window.visualViewport as { height?: number }).height;
      window.visualViewport!.dispatchEvent(new Event("resize"));
    });
  }
  await words.blur();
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
    // A selection at the capture's top: the formatting bar stays inside the dialog.
    const captureWords = page.getByRole("textbox", { name: "New capture" });
    await expect.poll(() => isLiveEditor(captureWords)).toBe(true);
    await captureWords.fill("A first line to select");
    await page.keyboard.press("ControlOrMeta+a");
    const captureBar = page.getByRole("toolbar", { name: "Formatting" });
    await expect(captureBar).toHaveCSS("visibility", "visible");
    const [dialogBox, barInCapture] = await Promise.all([page.getByRole("dialog").boundingBox(), captureBar.boundingBox()]);
    if (!dialogBox || !barInCapture || barInCapture.y < dialogBox.y || barInCapture.y + barInCapture.height > dialogBox.y + dialogBox.height) {
      failures.push("inbox, the capture open: the formatting toolbar leaves the dialog");
    }
    await captureWords.fill("");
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
    failures.push(...(await formattingFailures(page, "note")));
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
      ...(await formattingFailures(page, "write", pageText.first(), page.getByRole("region", { name: "The page" }).getByRole("heading").first(), "the point's heading")),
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

    // Menus and dialogs are drawers from the bottom, that follow the finger
    // and lose nothing (decision 0021).
    const drawer = page.locator("[data-slot=drawer-popup]").last();
    const atBottom = async (screen: string) => {
      await expect(drawer, `${screen} opens a drawer`).toBeVisible();
      // Measured once its slide in has ended.
      await drawer.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
      const box = await drawer.boundingBox();
      if (!box || Math.abs(box.y + box.height - 844) > 1 || box.width !== 390) failures.push(`${screen}: not a drawer across the bottom`);
    };
    const dragDown = async () => {
      const box = (await drawer.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + 6);
      await page.mouse.down();
      for (let step = 1; step <= 10; step++) await page.mouse.move(box.x + box.width / 2, box.y + 6 + step * 40);
      await page.mouse.up();
      await expect(drawer).toBeHidden();
    };
    const tapOutside = async () => {
      await page.mouse.click(195, 20);
      await expect(drawer).toBeHidden();
    };
    const rowsTallEnough = async (screen: string, rows: Locator) => {
      for (const height of await rows.evaluateAll((all) => all.map((row) => row.getBoundingClientRect().height))) {
        if (height < 44) failures.push(`${screen}: a row ${height}px tall, under 44`);
      }
    };
    // A finger: Chromium's touch input, which a page's mouse cannot stand in for.
    const touch = await page.context().newCDPSession(page);
    /** Once nothing on the page is still sliding or fading in. */
    const still = () =>
      page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
            .map((animation) => animation.finished.catch(() => undefined)),
        ),
      );
    const tap = async (target: Locator) => {
      await expect(target).toBeVisible();
      await still();
      const box = (await target.boundingBox())!;
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    /** A finger on the screen, moved down by `distance` (up when negative), then lifted. */
    const slide = async (from: { x: number; y: number }, distance: number) => {
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
      for (let step = 1; step <= 10; step++) {
        await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x, y: from.y + (step * distance) / 10 }] });
      }
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    /** Whether every part of it is painted, not faded out with something around it. */
    const painted = (target: Locator) =>
      target.evaluate((element) => {
        for (let part: Element | null = element; part; part = part.parentElement) {
          if (getComputedStyle(part).opacity === "0") return false;
        }
        return true;
      });
    // A phone's keyboard, 336px tall, as the browser reports it: a shorter visual viewport.
    const keyboardLine = 844 - 336;
    const keyboardUp = async () => {
      await page.evaluate((height) => {
        Object.defineProperty(window.visualViewport, "height", { configurable: true, get: () => height });
        window.visualViewport!.dispatchEvent(new Event("resize"));
      }, keyboardLine);
      await settled();
    };
    const keyboardDown = async () => {
      await page.evaluate(() => {
        delete (window.visualViewport as { height?: number }).height;
        window.visualViewport!.dispatchEvent(new Event("resize"));
      });
      await settled();
    };
    const aboveKeyboard = async (screen: string, part: string, target: Locator) => {
      const box = await target.boundingBox();
      if (!box || box.y < 0 || box.y + box.height > keyboardLine) failures.push(`${screen}: ${part} is not above the keyboard`);
    };
    const settled = () => drawer.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));

    await atBottom("the capture on a phone");
    // The keyboard up: the capture's foot, "Add a photo", sits on it, and the words shrink to fit.
    await keyboardUp();
    const photo = await drawer.getByRole("button", { name: "Add a photo" }).boundingBox();
    if (!photo || photo.y + photo.height > keyboardLine) failures.push(`capture on a phone: "Add a photo" is under the keyboard`);
    const words = await capture.boundingBox();
    if (!words || words.height < 120) failures.push(`capture on a phone: the words have ${words?.height}px above the keyboard`);
    await keyboardDown();
    const inboxRows = page.getByRole("table", { name: "Inbox" }).getByRole("link");
    await capture.fill(`Swiped away on a phone, ${theme}`);
    await dragDown();
    await expect(inboxRows.first()).toHaveText(`Swiped away on a phone, ${theme}`);
    await page.getByRole("main").getByRole("button", { name: "Add", exact: true }).click();
    await atBottom("the capture on a phone, opened by Add");
    await capture.fill(`Tapped away on a phone, ${theme}`);
    await tapOutside();
    await expect(inboxRows.first()).toHaveText(`Tapped away on a phone, ${theme}`);
    await page.reload();
    await expect(inboxRows.first()).toHaveText(`Tapped away on a phone, ${theme}`);
    await expect(inboxRows.nth(1)).toHaveText(`Swiped away on a phone, ${theme}`);

    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    await page.getByRole("button", { name: /workspace menu/ }).click();
    await atBottom("workspace menu on a phone");
    failures.push(...(await contrastFailures(page, "workspace menu on a phone")));
    await rowsTallEnough("workspace menu on a phone", page.getByRole("menu").getByRole("menuitem"));
    await noSideways("workspace menu on a phone");
    await dragDown();
    await expect(page.getByRole("button", { name: /workspace menu/ })).toBeFocused();
    await page.keyboard.press("Escape");
    // A sub-menu, by touch: its own drawer, named, with its rows showing.
    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    await tap(page.getByRole("button", { name: "Toggle sidebar" }));
    await tap(page.getByRole("button", { name: /workspace menu/ }));
    // A tap just as the menu opens can be taken for the one that opened it, so it is tried again.
    await expect(async () => {
      if (!(await page.getByRole("dialog", { name: "Theme" }).isVisible())) await tap(page.getByRole("menuitem", { name: "Theme" }));
      await expect(page.getByRole("dialog", { name: "Theme" })).toBeVisible({ timeout: 1000 });
    }).toPass();
    await settled();
    const themeRow = page.getByRole("menuitemradio", { name: "Dark" });
    if (!(await painted(themeRow))) failures.push("workspace menu on a phone: the Theme sub-menu's rows are not painted");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Theme" })).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    // A long list scrolls in its drawer under the finger, to its last row, and the drawer stays.
    await page.goto("/notecards");
    await tap(page.getByRole("combobox", { name: "Filter by tag" }));
    await expect(page.getByRole("dialog", { name: "Filter by tag" })).toBeVisible();
    await settled();
    const lastTag = drawer.getByRole("option", { name: "craft" });
    for (let swipe = 0; swipe < 6 && !(await lastTag.evaluate((row) => row.getBoundingClientRect().bottom <= 844)); swipe++) {
      await slide({ x: 195, y: 780 }, -500);
    }
    await expect(drawer).toBeVisible();
    const lastBox = await lastTag.boundingBox();
    const listTop = (await drawer.boundingBox())!.y;
    if (!lastBox || lastBox.y < listTop || lastBox.y + lastBox.height > 844) failures.push("tag filter on a phone: the last tag is out of reach");
    // The list comes to rest after the flick before the finger taps.
    await expect.poll(() => lastTag.evaluate((row) => new Promise((done) => {
      const at = row.getBoundingClientRect().y;
      setTimeout(() => done(row.getBoundingClientRect().y === at), 150);
    }))).toBe(true);
    await tap(lastTag);
    await expect(page.getByRole("combobox", { name: "Filter by tag" })).toHaveText(/craft/);

    await page.goto(`/notes/${paper}`);
    // readingFailures waits for the streamed page to settle on its live parts.
    failures.push(...(await readingFailures({ screen: "note on a phone", name: "body", element: page.getByLabel("Body") })));
    failures.push(...(await noteLayoutFailures(page, "note on a phone")));
    // The words start on the first screen.
    const phoneWords = await page.getByLabel("Body").boundingBox();
    if (!phoneWords || phoneWords.y >= 844 - 48) failures.push("note on a phone: the words start below the first screen");
    await noSideways("note on a phone");
    failures.push(...(await formattingFailures(page, "note on a phone")));

    // The tag picker by touch, the note's tags far down its list: the handle
    // and search field stay at the drawer's top, and a drag from there closes it.
    const tagsOpener = page.getByRole("combobox", { name: "Tags" });
    await expect(tagsOpener).toHaveCount(1);
    await tap(tagsOpener);
    const tagsDrawer = page.getByRole("dialog", { name: "Tags" });
    await expect(tagsDrawer).toBeVisible();
    await settled();
    const top = (await tagsDrawer.boundingBox())!.y;
    for (const [part, fixed] of [
      ["handle", tagsDrawer.locator("[data-slot=drawer-swipe-handle]")],
      ["search field", tagsDrawer.getByRole("combobox", { name: "Tags" })],
    ] as const) {
      const box = await fixed.boundingBox();
      if (!box || box.y < top || box.y + box.height > 844) failures.push(`tag picker on a phone: its ${part} is off the drawer`);
    }
    // Opened by a finger, the list shows first; the keyboard comes when the field is tapped (decision 0021).
    await expect(tagsDrawer.getByRole("combobox", { name: "Tags" })).not.toBeFocused();
    await slide({ x: 195, y: top + 6 }, 400);
    await expect(tagsDrawer).toBeHidden();
    await expect(tagsOpener).toHaveCount(1);

    // A picker with search: its field at the top of the drawer, taking typing.
    await page.getByLabel("Link a note").click();
    await atBottom("link a note on a phone");
    const search = drawer.getByRole("combobox", { name: "Link a note" });
    await expect(search).toBeFocused();
    // With the keyboard up, a filter that leaves one note keeps the field and the note above it.
    await keyboardUp();
    await search.pressSequentially("Heard");
    await expect(drawer.getByRole("option").first()).toBeVisible();
    await settled();
    await aboveKeyboard("link a note on a phone", "the search field", search);
    await aboveKeyboard("link a note on a phone", "the one note found", drawer.getByRole("option").first());
    await keyboardDown();
    await rowsTallEnough("link a note on a phone", drawer.getByRole("option"));
    failures.push(...(await contrastFailures(page, "link a note on a phone")));
    await noSideways("link a note on a phone");
    await tapOutside();
    await expect(page.getByLabel("Link a note")).toHaveText("Heard");
    await expect(page.getByLabel("Link a note")).toBeFocused();

    await page.goto(`/pieces/${pieceId}/write`);
    const phoneText = page.getByRole("region", { name: "The page" }).getByRole("textbox").first();
    await phoneText.fill("Naming the claim turns a feeling into a sentence I can test.");
    failures.push(...(await readingFailures({ screen: "write on a phone", name: "the page", element: phoneText })));
    failures.push(...(await formattingFailures(page, "write on a phone", phoneText)));
    await noSideways("write on a phone");

    await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await touch.detach();

    // The pages above are checked closely; every other one is loaded on a phone too.
    for (const path of ["/notecards", "/essays", `/pieces/${pieceId}`, `/pieces/${pieceId}/gather`, `/pieces/${pieceId}/arrange`, "/import", "/export", "/pieces/new"]) {
      await visit(path);
    }

    }
  expect(failures, failures.join("\n")).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("A19 the landing, sign-in and sign-up pages keep their text readable in both themes, and paint in the stored one from the first frame", async ({
  page,
}) => {
  const failures: string[] = [];
  for (const theme of themes) {
    await page.emulateMedia({ colorScheme: theme });
    // The landing page, at the home address, on a laptop and a phone.
    for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      await page.goto("/");
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { level: 1, name: "Do your own thinking." })).toBeVisible();
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
      failures.push(...(await contrastFailures(page, `landing ${size.width}px (${theme})`)));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 0) failures.push(`landing ${size.width}px (${theme}): ${overflow}px wider than the screen`);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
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
