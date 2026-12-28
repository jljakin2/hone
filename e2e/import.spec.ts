import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { adminClient, expect, test } from "./support/accounts";
import { workspaceIdOf } from "./support/notes";
import { markdownOf, selectIn } from "./support/editor";
import { aboveAVault, chooseFolder, row, openDetails } from "./support/vault";

async function counts(accountId: string) {
  const admin = adminClient();
  const workspaceId = await workspaceIdOf(accountId);
  const [notes, tags, links] = await Promise.all(
    (["notes", "tags", "note_links"] as const).map((table) =>
      admin.from(table).select("*", { count: "exact", head: true }).eq("workspace_id", workspaceId),
    ),
  );
  return { notes: notes.count, tags: tags.count, links: links.count };
}

async function importedNotes(accountId: string) {
  const { data, error } = await adminClient()
    .from("notes")
    .select("id, source_path, title, kind, in_inbox, body, frontmatter, source, source_page, note_tags(tags(name))")
    .eq("workspace_id", await workspaceIdOf(accountId));
  if (error) throw error;
  const byPath = (a: { source_path: string | null }, b: { source_path: string | null }) =>
    (a.source_path ?? "").toLowerCase().localeCompare((b.source_path ?? "").toLowerCase());
  return data.sort(byPath).map(({ note_tags, ...note }) => ({
    ...note,
    tags: note_tags
      .flatMap((row) => row.tags)
      .map((tag) => tag.name)
      .sort((a, b) => a.localeCompare(b)),
  }));
}

test("A16 the import page shows where to find a vault and names a folder picked above it; a vault is previewed with nothing saved, brought in as notes with their tags, links and images, each image shown where a note embeds it, and brought in again adds nothing and keeps the writer's edits", async ({ page, signedIn }) => {
  await page.goto("/notecards");
  await page.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menuitem", { name: "Import a vault" }).click();
  await expect(page).toHaveURL("/import");
  await expect(page.getByRole("heading", { name: "Import a vault", level: 1 })).toBeVisible();

  // The fastest way in is on the page; the full guide opens in place.
  await expect(page.getByRole("list", { name: "The fastest way in" })).toBeVisible();
  const guide = page.getByRole("region", { name: "Where is my vault?" });
  await expect(guide).toBeHidden();
  await page.getByRole("button", { name: "Where is my vault?" }).click();
  await expect(guide.getByRole("heading", { level: 3 }).first()).toHaveText("From inside Obsidian");
  await expect(page).toHaveURL("/import");

  // A folder picked above the vault is named before anything is read, and the vault inside can be taken from it.
  await chooseFolder(page, aboveAVault);
  await expect(page.getByRole("region", { name: "Import a vault" }).getByRole("alert")).toContainText(
    "You picked “Documents”. Your vault is “Notes”, inside it at Writing/Notes. Choose “Notes”.",
  );
  await expect(page.getByRole("button", { name: /^Import/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Bring in “Notes” only" }).click();
  await expect(row(page.getByRole("region", { name: "What will come in" }), "Markdown files")).toHaveText("2 new");
  await page.getByRole("button", { name: "Choose another folder" }).click();

  // The vault itself: no warning, straight to what will come in.
  await chooseFolder(page);
  const preview = page.getByRole("region", { name: "What will come in" });
  await expect(row(preview, "Markdown files")).toHaveText("4 new");
  await expect(row(preview, "Tags")).toHaveText("5 new");
  await expect(row(preview, "Links")).toHaveText("4 new");
  await expect(row(preview, "Links to missing files")).toHaveText("2");
  await expect(row(preview, "Images, videos, PDFs and audio")).toHaveText("5 new, 3 KB");
  await expect(row(preview, "Not brought in")).toHaveText("1");
  await expect(page.getByRole("button", { name: "Import 4 Markdown files, 2 images, 1 video, 1 PDF and 1 audio file" })).toBeEnabled();
  await expect(page.getByRole("region", { name: "Import a vault" }).getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("may be a folder inside your vault")).toHaveCount(0);

  expect(await counts(signedIn.id)).toEqual({ notes: 0, tags: 0, links: 0 });

  await page.getByRole("button", { name: "Import 4 Markdown files, 2 images, 1 video, 1 PDF and 1 audio file" }).click();
  await expect(page.getByRole("heading", { name: "Import finished" })).toBeVisible();
  const result = page.getByRole("region", { name: "Import finished" });
  await expect(row(result, "Markdown files")).toHaveText("4 brought in");
  await expect(row(result, "Tags")).toHaveText("5 created");
  await expect(row(result, "Links")).toHaveText("4 made");
  await expect(row(result, "Images, videos, PDFs and audio")).toHaveText("5 brought in, 3 KB");
  expect(await counts(signedIn.id)).toEqual({ notes: 4, tags: 5, links: 4 });

  const notes = await importedNotes(signedIn.id);
  expect(notes.map(({ source_path, title, kind, in_inbox, tags }) => ({ source_path, title, kind, in_inbox, tags })))
    .toEqual([
      { source_path: "Habits.md", title: "Small habits", kind: "quote", in_inbox: false, tags: ["habits", "Writing"] },
      {
        source_path: "ideas/Compounding.md",
        title: "Compounding",
        kind: "idea",
        in_inbox: false,
        tags: ["area/money", "growth", "habits"],
      },
      { source_path: "ideas/Deep work.md", title: "Deep work", kind: "experiment", in_inbox: false, tags: [] },
      { source_path: "Welcome.md", title: "Welcome", kind: "idea", in_inbox: false, tags: ["start"] },
    ]);
  const habits = notes[0];
  expect(habits.body).toBe("Habits compound, like [[ideas/Compounding|compounding]] interest.\n");
  expect(habits.frontmatter).toBe("title: Small habits\ntags: [habits, Writing]\nkind: quote\naliases:\n  - Tiny habits");
  // A note's source: and page: come in as its source and where in it; the others have none.
  expect(notes.map(({ source, source_page }) => ({ source, source_page }))).toEqual([
    { source: null, source_page: null },
    { source: null, source_page: null },
    { source: "Cal Newport, Deep Work", source_page: "42" },
    { source: null, source_page: null },
  ]);

  await page.getByRole("link", { name: "Open Primitives" }).click();
  await page.getByRole("table", { name: "Primitives" }).getByRole("link", { name: /Small habits/ }).click();
  // At this width the panel names what is linked once, in the stepping stones' outline: each linked note, with the notes one step on under it.
  const linked = (await openDetails(page)).getByRole("list", { name: "Linked to this primitive" });
  await expect(linked.locator(":scope > li > div").getByRole("link")).toHaveText(["Compounding", "Deep work", "Welcome"]);

  // An image a note embeds shows where the embed sits, on a phone too, its text kept as written.
  await linked.locator(":scope > li > div").getByRole("link", { name: "Deep work" }).click();
  // A tall phone, so the last line typed below is one the editor draws: it leaves out lines far under the screen.
  await page.setViewportSize({ width: 390, height: 1000 });
  const body = page.getByRole("textbox", { name: "Body" });
  const images = page.locator(".cm-embed-image");
  await expect(images).toHaveCount(1);
  await expect(images.first()).toHaveAttribute("alt", "diagram.png");
  await expect(images.first()).toHaveJSProperty("complete", true);
  expect(await images.first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1);
  await expect(body).not.toContainText("![[diagram.png]]");
  // Typed: one that asks to be wider than the screen, and one Hone does not have.
  const typedAfter = await markdownOf(body);
  await body.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\n![[diagram.png|2000]]\n![[nothere.png]]\nLast");
  await expect(images).toHaveCount(2);
  await expect(page.getByText("nothere.png isn’t in Hone")).toBeVisible();
  await expect(body).not.toContainText("![[diagram.png|2000]]");
  const column = (await body.boundingBox())!;
  const wide = (await images.nth(1).boundingBox())!;
  expect(wide.x + wide.width).toBeLessThanOrEqual(column.x + column.width + 0.5);
  expect(wide.width).toBeGreaterThan(300);
  const typedText = `${typedAfter}\n![[diagram.png|2000]]\n![[nothere.png]]\nLast`;
  expect(await markdownOf(body)).toBe(typedText);
  // In this account's workspace: the export test brings the same vault in beside it.
  const workspaceId = await workspaceIdOf(signedIn.id);
  await expect
    .poll(
      async () =>
        (await adminClient().from("notes").select("body").eq("workspace_id", workspaceId).eq("source_path", "ideas/Deep work.md").single())
          .data?.body,
    )
    .toBe(typedText);

  // Opened again, the images have their room from the editor's first paint: the line under them never moves.
  await page.addInitScript(() => {
    const tops: number[] = [];
    Object.assign(window, { lastLineTops: tops });
    const watch = () => {
      const line = [...document.querySelectorAll(".cm-content .cm-line")].find((one) => one.textContent === "Last");
      if (line) tops.push(Math.round(line.getBoundingClientRect().top + window.scrollY));
      if (performance.now() < 6000) requestAnimationFrame(watch);
      else Object.assign(window, { lastLineDone: true });
    };
    requestAnimationFrame(watch);
  });
  await page.reload();
  await expect(images).toHaveCount(2);
  await expect(images.nth(1)).toHaveJSProperty("complete", true);
  await page.waitForFunction(() => "lastLineDone" in window);
  const tops = await page.evaluate(() => (window as unknown as { lastLineTops: number[] }).lastLineTops);
  expect(tops.length).toBeGreaterThan(0);
  expect(new Set(tops)).toEqual(new Set([tops[0]]));

  // Typed on an embed's line with its image drawn, every line break stays.
  const embedLine = typedText.indexOf("![[diagram.png|2000]]");
  await selectIn(body, embedLine);
  await page.keyboard.type("ab");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("Z");
  expect(await markdownOf(body)).toBe(`${typedText.slice(0, embedLine)}ab!Z${typedText.slice(embedLine + 1)}`);
  await page.setViewportSize({ width: 1280, height: 720 });

  // The same folder again, after the writer edited one of its notes.
  await adminClient().from("notes").update({ title: "Habits, edited", body: "Rewritten." }).eq("id", habits.id);
  const before = await counts(signedIn.id);
  await page.goto("/import");
  await chooseFolder(page);
  const again = page.getByRole("region", { name: "What will come in" });
  await expect(row(again, "Markdown files")).toHaveText("0 new, 4 already here");
  await expect(row(again, "Tags")).toHaveText("0 new");
  await expect(row(again, "Links")).toHaveText("0 new");
  await expect(row(again, "Files")).toHaveText("0 new, 5 already here");
  await expect(page.getByText("Everything in this folder is already here.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Import \d+/ })).toHaveCount(0);

  expect(await counts(signedIn.id)).toEqual(before);
  const after = (await importedNotes(signedIn.id))[0];
  expect(after).toMatchObject({ title: "Habits, edited", body: "Rewritten." });
});

/** Takes the vault back out of the workspace, as if it had never come in. Files already sent are counted as sent when sent again. */
async function forgetVault(accountId: string) {
  const admin = adminClient();
  const workspaceId = await workspaceIdOf(accountId);
  for (const table of ["notes", "tags", "vault_files"] as const) {
    const { error } = await admin.from(table).delete().eq("workspace_id", workspaceId);
    if (error) throw error;
  }
}

test("A23 an import cut off part way loses no links: an answer lost after its files were saved and then Stop here, a tab closed before the links were made, and links missing between files already here are each put right by importing the same folder again", async ({ page, signedIn }, testInfo) => {
  // What the import page asks of the server after the folder is checked, in order: the notes a batch at a time, then the links.
  const isAction = (request: { method(): string; headers(): Record<string, string> }) =>
    request.method() === "POST" && "next-action" in request.headers();

  // A vault of two batches of notes, each note linking to the next: 149 links, one of them across the batches.
  const chain = testInfo.outputPath("Chain");
  await mkdir(chain, { recursive: true });
  const name = (n: number) => `Note ${String(n).padStart(3, "0")}`;
  for (let n = 0; n < 150; n++) await writeFile(path.join(chain, `${name(n)}.md`), n < 149 ? `Then [[${name(n + 1)}]].\n` : "The last.\n");

  // The first batch is saved and its answer never arrives.
  await page.goto("/import");
  await chooseFolder(page, chain);
  let asked = 0;
  await page.route("**/import", async (route) => {
    if (!isAction(route.request()) || asked++ > 0) return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.getByRole("button", { name: "Import 150 Markdown files" }).click();
  await page.getByRole("button", { name: "Stop here" }).click();
  await expect(page.getByRole("heading", { name: "Import stopped" })).toBeVisible();
  // The batch that was saved has its links, though the page never heard it was saved.
  expect(await counts(signedIn.id)).toEqual({ notes: 100, tags: 0, links: 99 });
  const stopped = page.getByRole("region", { name: "Import stopped" });
  // Counted from what is stored, not from the answers that arrived.
  await expect(row(stopped, "Markdown files")).toHaveText("100 of 150 brought in");
  await expect(row(stopped, "Links")).toHaveText("99 of 149 made");
  await page.unroute("**/import");
  await page.getByRole("button", { name: "Import another" }).click();
  await chooseFolder(page, chain);
  await page.getByRole("button", { name: "Import 50 Markdown files" }).click();
  await expect(page.getByRole("heading", { name: "Import finished" })).toBeVisible();
  expect(await counts(signedIn.id)).toEqual({ notes: 150, tags: 0, links: 149 });

  // The tab is closed after the notes are saved and before the links are made.
  await forgetVault(signedIn.id);
  const whole = { notes: 4, tags: 5, links: 4 };
  const everything = "Import 4 Markdown files, 2 images, 1 video, 1 PDF and 1 audio file";
  const tab = await page.context().newPage();
  await tab.goto("/import");
  await chooseFolder(tab);
  await expect(tab.getByRole("button", { name: everything })).toBeEnabled();
  let sent = 0;
  const cutOff = new Promise<void>((resolve) => {
    void tab.route("**/import", async (route) => {
      if (!isAction(route.request()) || sent++ === 0) return route.continue();
      await route.abort();
      resolve();
    });
  });
  await tab.getByRole("button", { name: everything }).click();
  await cutOff;
  await tab.close();
  expect(await counts(signedIn.id)).toEqual({ ...whole, links: 0 });

  await page.goto("/import");
  await chooseFolder(page);
  const later = page.getByRole("region", { name: "What will come in" });
  await expect(row(later, "Markdown files")).toHaveText("0 new, 4 already here");
  await expect(row(later, "Links written in files already here, not made in Hone")).toHaveText("4");
  await page.getByRole("button", { name: /^Import \d/ }).click();
  await expect(page.getByRole("heading", { name: "Import finished" })).toBeVisible();
  expect(await counts(signedIn.id)).toEqual(whole);

  // Every file here and the links gone: checking says so, apart from the links of new files, and makes them.
  const workspaceId = await workspaceIdOf(signedIn.id);
  const unlinked = await adminClient().from("note_links").delete().eq("workspace_id", workspaceId);
  if (unlinked.error) throw unlinked.error;
  await page.getByRole("button", { name: "Import another" }).click();
  await chooseFolder(page);
  const again = page.getByRole("region", { name: "What will come in" });
  await expect(row(again, "Markdown files")).toHaveText("0 new, 4 already here");
  await expect(row(again, "Links")).toHaveText("0 new");
  await expect(row(again, "Links written in files already here, not made in Hone")).toHaveText("4");
  await page.getByRole("button", { name: "Make 4 links" }).click();
  await expect(row(page.getByRole("region", { name: "Import finished" }), "Links")).toHaveText("4 made");
  expect(await counts(signedIn.id)).toEqual(whole);
});
