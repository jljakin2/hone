import type { Locator, Page } from "@playwright/test";

import { adminClient, expect, test } from "./support/accounts";
import { linksOf, seedLinks, seedNotes, tagsOfNote } from "./support/notes";

// The note page saves itself and reads like a note (decision 0016).

async function noteRow(id: string) {
  const { data, error } = await adminClient()
    .from("notes")
    .select("title, kind, source, body")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

const bodyOf = async (id: string) => (await noteRow(id))?.body;

function body(page: Page) {
  return page.getByRole("textbox", { name: "Body" });
}

function linkField(page: Page) {
  return page.getByRole("combobox", { name: "Link a note" });
}

// Words typed before the page has started up can be lost to it, so a test waits until it has.
async function openNote(page: Page, id: string) {
  await page.goto(`/notes/${id}`);
  await page.waitForLoadState("networkidle");
}

// On a phone the frame settles after the page starts up and can draw its contents again, so this waits for a box.
async function boxOf(locator: Locator) {
  let box: Awaited<ReturnType<Locator["boundingBox"]>> = null;
  await expect.poll(async () => (box = await locator.boundingBox()), { message: "on the page" }).not.toBeNull();
  return box!;
}

test("a note saves as I type: no Save button, and leaving, reloading, closing the tab or going offline loses nothing", async ({
  page,
  context,
  signedIn,
}) => {
  const [id] = await seedNotes(signedIn.id, [{ title: "Paper first", kind: "idea", body: "Start" }]);
  await openNote(page, id);
  await expect(body(page)).toHaveValue("Start");
  await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);

  // Typed, then straight to another page.
  await body(page).fill("Start, then leave at once");
  await page.getByRole("link", { name: "Notecards" }).click();
  await expect(page).toHaveURL("/notecards");
  await expect.poll(() => bodyOf(id)).toBe("Start, then leave at once");

  // Typed while every save is refused, then reloaded: the words come back and are sent.
  await openNote(page, id);
  await page.route("**/note-save", (route) => route.abort());
  await body(page).fill("Reloaded before it reached the server");
  await expect(page.getByText("Not saved yet. Retrying.")).toBeVisible();
  await page.unrouteAll({ behavior: "wait" });
  await page.reload();
  await expect(body(page)).toHaveValue("Reloaded before it reached the server");
  await expect.poll(() => bodyOf(id)).toBe("Reloaded before it reached the server");

  // Typed, then the tab closed before the save went: the next page sends it.
  const other = await context.newPage();
  await openNote(other, id);
  await other.route("**/note-save", (route) => route.abort());
  await body(other).fill("Written just before closing the tab");
  await other.close();
  await page.goto("/");
  await expect.poll(() => bodyOf(id)).toBe("Written just before closing the tab");

  // Typed offline: kept, and sent once the connection is back.
  await openNote(page, id);
  await expect(body(page)).toHaveValue("Written just before closing the tab");
  await context.setOffline(true);
  await body(page).fill("Written on a train with no signal");
  await expect(page.getByText("Not saved yet. Retrying.")).toBeVisible();
  expect(await bodyOf(id)).toBe("Written just before closing the tab");
  await context.setOffline(false);
  await expect.poll(() => bodyOf(id), { timeout: 15_000 }).toBe("Written on a train with no signal");
  await expect(page.getByText("Not saved yet. Retrying.")).toHaveCount(0);
});

test("the title and words come first at reading width, as plain text, with kind, source and date on one quiet line", async ({
  page,
  signedIn,
}) => {
  const [id] = await seedNotes(signedIn.id, [
    {
      title: "Slow is smooth",
      kind: "idea",
      source: "A climbing coach",
      body: "Hurrying the first draft makes every later one slower.\n\n".repeat(30),
    },
  ]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openNote(page, id);

  const title = page.getByRole("textbox", { name: "Title" });
  await expect(title).toHaveValue("Slow is smooth");
  await expect(page.getByText("Body", { exact: true })).toHaveCount(0);
  const titleBox = await boxOf(title);
  const bodyBox = await boxOf(body(page));
  const actionsBox = await boxOf(page.getByRole("button", { name: "Note actions" }));
  // The title and its "…" share the line above the words, edge to edge.
  expect(Math.abs(bodyBox.x - titleBox.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(bodyBox.x + bodyBox.width - (actionsBox.x + actionsBox.width))).toBeLessThanOrEqual(1);
  // Plain page text: no border, no box, and it grows with the words rather than scrolling.
  const look = await body(page).evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      border: style.borderTopWidth,
      background: style.backgroundColor,
      scrolls: element.scrollHeight > element.clientHeight + 1,
    };
  });
  expect(look.border).toBe("0px");
  expect(look.background).toBe("rgba(0, 0, 0, 0)");
  expect(look.scrolls).toBe(false);

  // Kind, source and date sit on one line, under the title and above the words.
  const meta = page.getByRole("group", { name: "About this note" });
  const kind = meta.getByRole("combobox", { name: "Kind" });
  const source = meta.getByRole("textbox", { name: "Source" });
  const date = meta.locator("time");
  await expect(kind).toHaveText(/Idea/);
  await expect(source).toHaveValue("A climbing coach");
  const rows = await Promise.all([kind, source, date].map(async (part) => {
    const box = await boxOf(part);
    return box.y + box.height / 2;
  }));
  expect(Math.max(...rows) - Math.min(...rows)).toBeLessThan(8);
  // The source is as wide as its words: no gap before "· date".
  const sourceFit = await source.evaluate((element) => {
    const input = element as HTMLInputElement;
    const style = getComputedStyle(input);
    const context = document.createElement("canvas").getContext("2d")!;
    context.font = style.font;
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const borders = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    return input.getBoundingClientRect().width - padding - borders - context.measureText(input.value).width;
  });
  expect(Math.abs(sourceFit)).toBeLessThanOrEqual(4);
  const metaBox = await boxOf(meta);
  expect(metaBox.y).toBeGreaterThan(titleBox.y);
  expect(metaBox.y + metaBox.height).toBeLessThanOrEqual(bodyBox.y);

  // The kind changes from that line and saves itself.
  await kind.click();
  await page.getByRole("option", { name: "Question", exact: true }).click();
  await expect(kind).toHaveText(/Question/);
  await expect.poll(async () => (await noteRow(id))?.kind).toBe("question");
  await source.fill("A climbing coach, 2019");
  await expect.poll(async () => (await noteRow(id))?.source).toBe("A climbing coach, 2019");

  // Emptied, the title asks for one only once the writer has moved on, and keeps the old one meanwhile.
  await title.fill("");
  await expect(page.getByText("Needs a title")).toHaveCount(0);
  await body(page).click();
  await expect(page.getByText("Needs a title")).toBeVisible();
  await expect.poll(async () => (await noteRow(id))?.title).toBe("Slow is smooth");

  // On a phone, the words start on the first screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const phoneBody = await boxOf(body(page));
  expect(phoneBody.y).toBeLessThan(844 - 48);
});

// Titles as writers write them: 45 to 60 characters.
const longTitles = [
  "Editing is thinking twice about the same sentence", // 49
  "Notes that link themselves are notes nobody reads", // 49
  "A draft stalls when the claim is still only a feeling", // 53
  "Writing by hand slows the thinking down enough to choose", // 56
  "The second thought lands in the margin, never in the draft", // 58
  "Short notes are easier to link than long essays", // 47
  "Every outline is a guess about where the argument goes", // 54
  "Reading notes aloud shows which ones still make sense", // 53
  "Most ideas arrive while walking, not while sitting down", // 55
  "A note that cannot be found again was never really kept", // 56
  "Rewriting the opening last saves the whole piece", // 48
  "The claim should fit on one line before the draft starts", // 56
  "Tags help only when they name a question, not a topic", // 53
];

/** Every stone's label in the map that is cut: wrapped past three lines, or clipped. */
async function cutLabels(page: Page) {
  return page
    .getByRole("region", { name: "Stepping stones" })
    .locator("[data-stone-label]")
    .evaluateAll((labels) =>
      labels
        .filter((label) => {
          const element = label as HTMLElement;
          const lines = Math.round(element.clientHeight / parseFloat(getComputedStyle(element).lineHeight));
          return element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth || lines > 3;
        })
        .map((label) => label.textContent),
    );
}

/** Pairs of stones in the map whose boxes meet, by title. */
async function overlappingStones(page: Page) {
  return page
    .getByRole("group", { name: "Map of nearby notes" })
    .locator('[data-slot="stone"]')
    .evaluateAll((stones) => {
      const boxes = stones.map((stone) => ({ title: stone.textContent, box: stone.getBoundingClientRect() }));
      const meet = (a: DOMRect, b: DOMRect) =>
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      return boxes.flatMap((a, i) =>
        boxes.slice(i + 1).filter((b) => meet(a.box, b.box)).map((b) => `${a.title} / ${b.title}`),
      );
    });
}

/** Five near stones and eight far ones, every title 45 to 60 characters. */
async function seedLongMap(writer: string) {
  const [centre, ...rest] = await seedNotes(writer, [
    { title: "Think on paper, then on the screen, then on paper again", kind: "idea", body: "Words here.", tags: ["paper"] },
    ...longTitles.map((title) => ({ title, kind: "idea" })),
  ]);
  const near = rest.slice(0, 5);
  const far = rest.slice(5, 13);
  await seedLinks(writer, [
    ...near.map((id): [string, string] => [centre, id]),
    ...far.map((id, i): [string, string] => [near[i % 5], id]),
  ]);
  return { centre, near, far };
}

test("the graph sits beside the note when there is room and under it when there is not, every stone showing its full title with none overlapping", async ({
  page,
  signedIn,
}) => {
  test.setTimeout(60_000);
  const { centre, near, far } = await seedLongMap(signedIn.id);
  const stones = page.getByRole("region", { name: "Stepping stones" });
  const map = page.getByRole("group", { name: "Map of nearby notes" });
  const tags = page.getByRole("combobox", { name: "Tags" });
  const tie = page.getByRole("region", { name: "Tie it back" });

  async function check(where: "beside" | "under") {
    // The sidebar slides open and shut, so this waits for the page to settle where it should.
    const placed = async () => {
      const bodyBox = await boxOf(body(page));
      const stonesBox = await boxOf(stones);
      if (where === "beside") return stonesBox.x > bodyBox.x + bodyBox.width;
      const tieBox = await boxOf(tie);
      return stonesBox.y > tieBox.y + tieBox.height;
    };
    await expect.poll(placed, { message: `the graph ${where} the note` }).toBe(true);
    const bodyBox = await boxOf(body(page));
    const stonesBox = await boxOf(stones);
    const tagsBox = await boxOf(tags);
    if (where === "beside") expect(tagsBox.x).toBeGreaterThan(bodyBox.x + bodyBox.width);
    // Tags come under the graph, in the same column.
    expect(tagsBox.y).toBeGreaterThan(stonesBox.y + stonesBox.height - 1);
    // The words keep their reading width wherever the screen has it.
    if (page.viewportSize()!.width >= 1024) expect(bodyBox.width).toBeGreaterThan(480);

    const nearStones = map.getByRole("list", { name: "Linked to this note" }).locator(":scope > li > a");
    const farStones = map.getByRole("list", { name: "One step further out" }).getByRole("link");
    await expect(nearStones).toHaveCount(5);
    await expect(farStones).toHaveCount(8);
    for (const [i, id] of [...near, ...far].entries()) {
      await expect(map.locator(`a[href="/notes/${id}"]`)).toHaveText(longTitles[i]);
    }
    expect(await cutLabels(page)).toEqual([]);
    expect(await overlappingStones(page)).toEqual([]);
  }

  // At 1440 with the sidebar open there is room beside the words.
  await page.setViewportSize({ width: 1440, height: 900 });
  await openNote(page, centre);
  await check("beside");
  // The whole map fits in its column, with nothing to pan.
  const mapBox = await boxOf(map);
  expect(mapBox.x + mapBox.width).toBeLessThanOrEqual(1440);
  expect(mapBox.height).toBeLessThan(900);

  // At 1280 the open sidebar leaves no room, so the graph comes after Tie it back.
  await page.setViewportSize({ width: 1280, height: 900 });
  await check("under");
  // With the sidebar closed there is room again.
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await check("beside");
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();

  await page.setViewportSize({ width: 1024, height: 768 });
  await check("under");

  // On a phone the graph is a canvas that pans, opening on this note.
  await page.setViewportSize({ width: 390, height: 844 });
  await openNote(page, centre);
  await check("under");
  const canvas = page.locator("[data-stone-canvas]");
  const scroll = await canvas.evaluate((element) => ({
    width: element.scrollWidth,
    shown: element.clientWidth,
    left: element.scrollLeft,
  }));
  expect(scroll.width).toBeGreaterThan(scroll.shown);
  expect(Math.abs(scroll.left - (scroll.width - scroll.shown) / 2)).toBeLessThan(2);
  const centreBox = await boxOf(map.getByText("This note:").locator(".."));
  expect(centreBox.x).toBeGreaterThanOrEqual(0);
  expect(centreBox.x + centreBox.width).toBeLessThanOrEqual(390);
  // Panning brings every stone into view, clear of the faded edges.
  const canvasBox = await boxOf(canvas);
  for (const id of [...near, ...far]) {
    const stone = map.locator(`a[href="/notes/${id}"]`);
    await stone.scrollIntoViewIfNeeded();
    const box = await boxOf(stone);
    expect(box.x).toBeGreaterThanOrEqual(canvasBox.x + 16);
    expect(box.x + box.width).toBeLessThanOrEqual(canvasBox.x + canvasBox.width - 16);
  }
  // Panned all the way, the stones at either end still sit clear of the fade.
  for (const end of ["start", "end"] as const) {
    await canvas.evaluate((element, to) => (element.scrollLeft = to === "start" ? 0 : element.scrollWidth), end);
    const edges = await map.locator('[data-slot="stone"]').evaluateAll((stones) =>
      stones.map((stone) => stone.getBoundingClientRect()).map(({ x, width }) => ({ x, right: x + width })),
    );
    const visible = edges.filter(({ x, right }) => right > canvasBox.x && x < canvasBox.x + canvasBox.width);
    for (const { x, right } of visible) {
      if (end === "start") expect(x).toBeGreaterThanOrEqual(canvasBox.x + 16);
      else expect(right).toBeLessThanOrEqual(canvasBox.x + canvasBox.width - 16);
    }
  }
});

test("a map of three near stones with long titles cuts none of them, on a desktop or a phone", async ({
  page,
  signedIn,
}) => {
  const [centre, ...near] = await seedNotes(signedIn.id, [
    { title: "Paper first", kind: "idea" },
    ...longTitles.slice(0, 3).map((title) => ({ title, kind: "idea" })),
  ]);
  await seedLinks(signedIn.id, near.map((id): [string, string] => [centre, id]));
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/notes/${centre}`);
    const nearStones = page
      .getByRole("region", { name: "Stepping stones" })
      .getByRole("list", { name: "Linked to this note" })
      .getByRole("link");
    await expect(nearStones).toHaveCount(3);
    expect((await nearStones.allTextContents()).sort()).toEqual(longTitles.slice(0, 3).sort());
    expect(await cutLabels(page)).toEqual([]);
    expect(await overlappingStones(page)).toEqual([]);
  }
});

test("a title too long for three lines is cut there, and still named in full", async ({ page, signedIn }) => {
  const tooLong =
    "A title so long that no stone could ever hold it on three lines, however the map is drawn or the column set, even on the widest screen there is, and then some more";
  const [centre, huge] = await seedNotes(signedIn.id, [
    { title: "Paper first", kind: "idea" },
    { title: tooLong, kind: "idea" },
  ]);
  await seedLinks(signedIn.id, [[centre, huge]]);
  await page.setViewportSize({ width: 390, height: 844 });
  await openNote(page, centre);
  const hugeStone = page.getByRole("region", { name: "Stepping stones" }).getByRole("link", { name: tooLong });
  await expect(hugeStone).toBeVisible();
  expect(await cutLabels(page)).toEqual([tooLong]);
  await hugeStone.hover();
  // Base UI tooltips have no role; the link's own name is what is read out.
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText(tooLong);
});

test("delete is in the … menu, goes straight through with no question, and undo brings the note back whole", async ({
  page,
  signedIn,
}) => {
  const [id, other] = await seedNotes(signedIn.id, [
    { title: "Going, then back", kind: "story", body: "Words to keep.", tags: ["kept"] },
    { title: "Its neighbour", kind: "idea" },
  ]);
  await seedLinks(signedIn.id, [[id, other]]);
  await openNote(page, id);

  // Nothing to delete with beside the writing.
  await expect(page.getByRole("button", { name: /Delete/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("menuitem", { name: "Delete note" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveCount(0);
  const deleted = page.getByRole("status").filter({ hasText: "Note deleted." });
  await expect(deleted).toBeVisible();
  await expect.poll(() => noteRow(id)).toBeNull();

  await deleted.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Going, then back");
  await expect(body(page)).toHaveValue("Words to keep.");
  await expect.poll(() => noteRow(id)).toMatchObject({ title: "Going, then back", body: "Words to keep." });
  expect(await tagsOfNote(id)).toEqual(["kept"]);
  expect(await linksOf(id)).toEqual([other]);

  // Left alone, the delete stands and the page goes back to Notecards.
  await page.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("menuitem", { name: "Delete note" }).click();
  await expect(page).toHaveURL("/notecards", { timeout: 10_000 });
  await expect(page.getByRole("link", { name: /Going, then back/ })).toHaveCount(0);
  expect(await noteRow(id)).toBeNull();
});

test("Link a note… finds my notes as I type, untitled inbox captures by their first line, and a link shows at once", async ({
  page,
  signedIn,
}) => {
  const [id] = await seedNotes(signedIn.id, [
    { title: "Rivers and roads", kind: "idea" },
    { title: "Rivers in spate", kind: "quote" },
    { title: "", inInbox: true, body: "Rivers carve their own beds\nand then lie in them." },
  ]);
  await openNote(page, id);

  const field = linkField(page);
  await expect(field).toHaveAttribute("placeholder", "Link a note…");
  await field.pressSequentially("rivers");
  const options = page.getByRole("option");
  await expect(options).toHaveText(["Rivers carve their own beds", "Rivers in spate"]);

  await page.getByRole("option", { name: "Rivers carve their own beds" }).click();
  const linked = page.getByRole("list", { name: "Linked notes" });
  await expect(linked.getByRole("link", { name: "Rivers carve their own beds" })).toBeVisible();
  await expect.poll(async () => (await linksOf(id)).length).toBe(1);
});

test("nothing waits on the server: the page's frame shows within 100ms of a click, and with every write held back a second, an edit, a kind change, a link, a delete and its undo show within 100ms", async ({
  page,
  signedIn,
}) => {
  const [id] = await seedNotes(signedIn.id, [
    { title: "Fast enough to think", kind: "idea", body: "Start" },
    { title: "Something to link", kind: "idea" },
  ]);

  // Opened from Notecards on a desktop: the frame is on screen before the note's data arrives.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/notecards");
  await page.waitForLoadState("networkidle");
  const opened = await page
    .getByRole("list", { name: "Notes" })
    .getByRole("link", { name: /Fast enough to think/ })
    .evaluate(async (link) => {
      const start = performance.now();
      (link as HTMLElement).click();
      const framed = () => document.querySelector("[data-note-frame], [aria-label='Title']");
      while (!framed()) await new Promise(requestAnimationFrame);
      return performance.now() - start;
    });
  expect(opened).toBeLessThan(100);
  await expect(page).toHaveURL(`/notes/${id}`);
  await page.waitForLoadState("networkidle");
  await expect(body(page)).toHaveValue("Start");
  // Every write, save and server action alike, is held back a second on purpose.
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "GET") await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue().catch(() => undefined);
  });

  await body(page).focus();
  await page.keyboard.press("End");
  const typed = await page.evaluate(async () => {
    const start = performance.now();
    const field = document.activeElement as HTMLTextAreaElement;
    document.execCommand("insertText", false, " and on");
    while (field.value !== "Start and on") await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    if (field.value !== "Start and on") return Infinity;
    return performance.now() - start;
  });
  expect(typed).toBeLessThan(100);

  const kind = page.getByRole("combobox", { name: "Kind" });
  await kind.click();
  const changed = await page.getByRole("option", { name: "Story", exact: true }).evaluate(async (option) => {
    const trigger = document.querySelector('[aria-label="Kind"]')!;
    const start = performance.now();
    (option as HTMLElement).click();
    while (!trigger.textContent?.includes("Story")) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  expect(changed).toBeLessThan(100);

  // Searching is a read, so it is not held back; the link itself is.
  await linkField(page).pressSequentially("something");
  const linkedIn = await page.getByRole("option", { name: "Something to link" }).evaluate(async (option) => {
    const start = performance.now();
    (option as HTMLElement).click();
    const shown = () =>
      [...document.querySelectorAll('ul[aria-label="Linked notes"] a')].some(
        (link) => link.textContent === "Something to link",
      );
    while (!shown()) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  expect(linkedIn).toBeLessThan(100);

  await page.getByRole("button", { name: "Note actions" }).click();
  const gone = await page.getByRole("menuitem", { name: "Delete note" }).evaluate(async (item) => {
    const start = performance.now();
    (item as HTMLElement).click();
    const undo = () =>
      [...document.querySelectorAll('[role="status"] button')].find((button) => button.textContent === "Undo");
    while (!undo() || document.querySelector<HTMLElement>('[aria-label="Title"]')?.checkVisibility()) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  expect(gone).toBeLessThan(100);

  const back = await page.getByRole("button", { name: "Undo" }).evaluate(async (button) => {
    const start = performance.now();
    (button as HTMLElement).click();
    while (!document.querySelector<HTMLElement>('[aria-label="Title"]')?.checkVisibility()) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  expect(back).toBeLessThan(100);

  // And the server catches up behind.
  await expect.poll(() => noteRow(id), { timeout: 15_000 }).toMatchObject({ kind: "story", body: "Start and on" });
  await expect.poll(async () => (await linksOf(id)).length, { timeout: 15_000 }).toBe(1);
  await page.unrouteAll({ behavior: "wait" });
});
