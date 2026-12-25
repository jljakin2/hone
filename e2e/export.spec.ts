import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

import { adminClient, expect, test } from "./support/accounts";
import { imageBucket, onePixelPng } from "./support/images";
import { seedNotes, workspaceIdOf } from "./support/notes";
import { markdownOf } from "./support/editor";
import { importFolder, openDetails, ownerVault, row, sampleVault, shelvedVault } from "./support/vault";

/** Every file in a folder, by its path inside it. */
function filesIn(folder: string): Map<string, string> {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  return new Map(
    files.map((entry) => {
      const full = path.join(entry.parentPath, entry.name);
      return [path.relative(folder, full).split(path.sep).join("/"), readFileSync(full, "utf8")];
    }),
  );
}

/** The downloaded folder: each note's text, and each image's bytes. */
async function downloadExport(page: Page, notes?: number) {
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: notes ? `Download ${notes} Markdown files` : /^Download \d+ Markdown files$/ }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("hone-vault.zip");
  const zip = Object.entries(unzipSync(new Uint8Array(readFileSync(await download.path()))));
  const texts = new Map(zip.filter(([file]) => file.endsWith(".md")).map(([file, bytes]) => [file, strFromU8(bytes)]));
  const images = new Map(zip.filter(([file]) => !file.endsWith(".md")).map(([file, bytes]) => [file, bytes]));
  return { texts, images };
}

/** The workspace's notes, tags and links, by title, read past row-level security. */
async function workspaceAsWritten(accountId: string) {
  const admin = adminClient();
  const workspaceId = await workspaceIdOf(accountId);
  const notes = await admin
    .from("notes")
    .select("id, title, kind, body, source, source_page, note_tags(tags(name))")
    .eq("workspace_id", workspaceId);
  const links = await admin.from("note_links").select("note_a, note_b").eq("workspace_id", workspaceId);
  if (notes.error) throw notes.error;
  if (links.error) throw links.error;

  const titleOf = new Map(notes.data.map((note) => [note.id, note.title]));
  return {
    notes: notes.data
      .map(({ title, kind, body, source, source_page, note_tags }) => ({
        title,
        kind,
        body,
        source,
        source_page,
        tags: note_tags
          .flatMap((row) => row.tags)
          .map((tag) => tag.name.toLowerCase())
          .sort(),
      }))
      .sort((a, b) => a.title.localeCompare(b.title)),
    links: links.data.map((link) => [titleOf.get(link.note_a), titleOf.get(link.note_b)].sort().join(" ↔ ")).sort(),
  };
}

test("A17 the sample vault comes back out byte for byte, its image included, and with notes made in Hone every difference is listed and the export comes back in the same", async ({
  page,
  signedIn,
}, testInfo) => {
  await importFolder(page, 4);

  await page.goto("/notecards");
  await page.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menuitem", { name: "Export a vault" }).click();
  await expect(page).toHaveURL("/export");
  await expect(page.getByRole("heading", { name: "Export a vault", level: 1 })).toBeVisible();

  const untouched = page.getByRole("region", { name: "What will go out" });
  await expect(row(untouched, "Markdown files")).toHaveText("4");
  await expect(row(untouched, "Tags")).toHaveText("5");
  await expect(row(untouched, "Links")).toHaveText("4");
  await expect(row(untouched, "Vault files")).toHaveText("5");
  await expect(row(untouched, "Different from the vault")).toHaveText("0");
  await expect(page.getByRole("list", { name: "Differences" })).toHaveCount(0);

  const { texts: asImported, images: vaultImage } = await downloadExport(page, 4);
  // The images, the video, the PDF and the recording come back at their own paths, as their own bytes;
  // the HEIC photo as itself, not the JPEG copy Hone shows.
  const vaultFiles = ["ideas/clip.webm", "ideas/diagram.png", "ideas/outline.pdf", "ideas/photo.heic", "ideas/tone.mp3"];
  expect([...vaultImage.keys()].sort()).toEqual(vaultFiles);
  for (const file of vaultImage.keys()) {
    expect(Buffer.from(vaultImage.get(file)!), file).toEqual(readFileSync(path.join(sampleVault, file)));
  }
  const original = filesIn(sampleVault);
  const notes = [...original.keys()].filter((file) => file.endsWith(".md")).sort();
  // Only the file the import listed as not brought in stays behind.
  expect([...original.keys()].filter((file) => !notes.includes(file) && !vaultImage.has(file))).toEqual([
    ".obsidian/app.json",
  ]);
  expect([...asImported.keys()].sort()).toEqual(notes);
  for (const file of notes) expect(asImported.get(file), file).toBe(original.get(file));

  const admin = adminClient();
  const workspaceId = await workspaceIdOf(signedIn.id);

  // Then made in Hone: a note with a title no file name can hold, a source with
  // pages and a tag with a space, a note that spells an existing tag in capitals in its text, a tag
  // added to an imported note, a tag on no note, a link made in the details,
  // and a capture still in the inbox, untitled, with a photo.
  const [made, alpha, capture] = await seedNotes(signedIn.id, [
    { title: "What? Why", kind: "story", body: "Made in Hone.\n", tags: ["new tag"], source: "Notebook, March", sourcePage: "12–14" },
    { title: "Alpha", kind: "idea", body: "Uses #WRITING.\n" },
    { title: "", body: "Seen by the river", inInbox: true },
  ]);
  const photo = "00000000-0000-4000-8000-0000000000aa.png";
  const photoPath = `${workspaceId}/${capture}/${photo}`;
  const stored = await admin.storage.from(imageBucket).upload(photoPath, onePixelPng(), { contentType: "image/png" });
  if (stored.error) throw stored.error;
  const recorded = await admin.from("note_images").insert({
    workspace_id: workspaceId,
    note_id: capture,
    storage_path: photoPath,
    content_type: "image/png",
    byte_size: onePixelPng().length,
    width: 1,
    height: 1,
    created_by: signedIn.id,
  });
  if (recorded.error) throw recorded.error;
  const byTitle = async (title: string) =>
    (await admin.from("notes").select("id").eq("workspace_id", workspaceId).eq("title", title).single()).data!.id;
  const tagId = async (name: string) =>
    (await admin.from("tags").select("id").eq("workspace_id", workspaceId).eq("name", name).single()).data!.id;
  await admin.from("tags").insert([
    { workspace_id: workspaceId, name: "focus" },
    { workspace_id: workspaceId, name: "alpha" },
  ]);
  await admin.from("note_tags").insert([
    { note_id: await byTitle("Small habits"), tag_id: await tagId("focus"), workspace_id: workspaceId },
    { note_id: alpha, tag_id: await tagId("Writing"), workspace_id: workspaceId },
  ]);

  await page.goto(`/notes/${made}`);
  const details = await openDetails(page);
  await details.getByRole("button", { name: "Link a primitive…" }).click();
  await page.getByRole("combobox", { name: "Link a primitive" }).fill("Welc");
  await page.getByRole("option", { name: "Welcome", exact: true }).click();
  await expect(details.getByRole("list", { name: "Linked to this primitive" }).getByRole("link", { name: "Welcome" }).first()).toBeVisible();
  // The page shows the link before the server has it; wait for the server.
  await expect.poll(async () => (await workspaceAsWritten(signedIn.id)).links).toContain("Welcome ↔ What? Why");
  const before = await workspaceAsWritten(signedIn.id);

  await page.goto("/export");
  const summary = page.getByRole("region", { name: "What will go out" });
  await expect(row(summary, "Markdown files")).toHaveText("7, 3 made in Hone");
  await expect(row(summary, "Tags")).toHaveText("7, 1 on nothing left out");
  await expect(row(summary, "Images")).toHaveText("1");
  await expect(row(summary, "Different from the vault")).toHaveText("7");
  const differences = page.getByRole("list", { name: "Differences" }).getByRole("listitem");
  await expect(differences).toHaveText([
    /^WorkspaceTags on nothing aren’t exported: alpha\. A vault keeps tags only on its files\.$/,
    /^WorkspaceTag “Writing” comes back as “WRITING”: Alpha is the first file to write it that way\.$/,
    /^Alpha\.mdMade in Hone\.$/,
    /^Habits\.mdFrontmatter: tags updated\.$/,
    new RegExp(
      [
        "^Seen by the river\\.md",
        "Made in Hone\\.",
        "In the inbox: it comes back filed as an idea\\.",
        "1 image saved in attachments/ and embedded at the end\\.$",
      ].join(""),
    ),
    /^Welcome\.md1 link made in Hone added under “## Links”\.$/,
    new RegExp(
      [
        "^What- Why\\.md",
        "Made in Hone\\.",
        "Saved as “What- Why\\.md”: some characters in the title cannot go in a file name\\.",
        "Tag “new tag” comes back as “new-tag”: Obsidian tags have no spaces, commas or #\\.$",
      ].join(""),
    ),
  ]);

  const { texts: exported, images } = await downloadExport(page, 7);
  expect(exported.get("Seen by the river.md")).toBe(`Seen by the river\n\n![[${photo}]]\n`);
  expect([...images.keys()].sort()).toEqual([`attachments/${photo}`, ...vaultFiles]);
  expect(Buffer.from(images.get(`attachments/${photo}`)!)).toEqual(onePixelPng());
  expect(exported.get("What- Why.md")).toBe(
    '---\ntitle: What? Why\ntags:\n  - new-tag\nkind: story\nsource: Notebook, March\npage: "12–14"\n---\nMade in Hone.\n',
  );
  expect(exported.get("Alpha.md")).toBe("Uses #WRITING.\n");
  expect(exported.get("Welcome.md")).toBe(
    "A vault for testing the import. #start\n\nThis note has no frontmatter. It leads to [[Habits]] and to [[Missing note]].\n\n## Links\n\n- [[What- Why]]\n",
  );
  expect(exported.get("Habits.md")).toBe(
    "---\ntitle: Small habits\ntags:\n  - focus\n  - habits\n  - Writing\nkind: quote\naliases:\n  - Tiny habits\n---\nHabits compound, like [[ideas/Compounding|compounding]] interest.\n",
  );

  // Empty the workspace, then bring the export back in.
  const folder = testInfo.outputPath("exported");
  for (const [file, contents] of [...exported, ...images]) {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), contents);
  }
  await admin.from("notes").delete().eq("workspace_id", workspaceId);
  await admin.from("tags").delete().eq("workspace_id", workspaceId);
  await importFolder(page, 7, folder);

  const after = await workspaceAsWritten(signedIn.id);
  expect(after.links).toEqual(before.links);
  // The only differences are the ones listed: the tag on no note, the tag's
  // spelling, the tag's space, the Links section, and the capture coming back
  // filed under its first line, with its photo's embed in its text.
  const tags = await admin.from("tags").select("name").eq("workspace_id", workspaceId);
  expect(tags.data!.map((tag) => tag.name).sort()).toEqual(
    ["area/money", "focus", "growth", "habits", "new-tag", "start", "WRITING"].sort(),
  );
  expect(after.notes).toEqual(
    before.notes
      .map((note) =>
        note.title === "What? Why"
          ? { ...note, tags: ["new-tag"] }
          : note.title === "Welcome"
            ? { ...note, body: `${note.body}\n## Links\n\n- [[What- Why]]\n` }
            : note.title === ""
              ? { ...note, title: "Seen by the river", kind: "idea", body: `${note.body}\n\n![[${photo}]]\n` }
              : note,
      )
      .sort((a, b) => a.title.localeCompare(b.title)),
  );
});

/** Every note as the workspace holds it, by its path in the vault, with its tags, links and source by name. */
async function shelvesOf(workspaceId: string) {
  const admin = adminClient();
  const [notes, links, texts, tags] = await Promise.all([
    admin
      .from("notes")
      .select("id, title, body, source_path, kind, in_inbox, source, source_id, source_type, note_tags(tags(name))")
      .eq("workspace_id", workspaceId),
    admin.from("note_links").select("note_a, note_b").eq("workspace_id", workspaceId),
    admin.from("vault_texts").select("source_path, shelf, tags(name)").eq("workspace_id", workspaceId),
    admin.from("tags").select("name").eq("workspace_id", workspaceId),
  ]);
  for (const { error } of [notes, links, texts, tags]) if (error) throw error;
  const titleOf = new Map(notes.data!.map((note) => [note.id, note.title]));
  return {
    notes: Object.fromEntries(
      notes.data!.map(({ title, kind, in_inbox, source, source_id, source_type, note_tags }) => [
        title,
        {
          kind,
          inbox: in_inbox,
          type: source_type,
          source,
          from: source_id && titleOf.get(source_id),
          tags: note_tags.flatMap((one) => one.tags).map((tag) => tag.name).sort(),
        },
      ]),
    ),
    links: links.data!.map((link) => [titleOf.get(link.note_a), titleOf.get(link.note_b)].sort().join(" ↔ ")).sort(),
    texts: texts.data!.map((text) => text.source_path).sort(),
    tags: tags.data!.map((tag) => tag.name).sort(),
  };
}

test("A21 a vault sorted into folders comes in by its folders and back out byte for byte, and so does one imported before Hone read them, which sorts itself when a page opens, in two tabs at once", async ({
  page,
  signedIn,
}) => {
  const original = filesIn(shelvedVault);
  original.delete(".obsidian/app.json");
  const unchanged = async () => {
    await page.goto("/export");
    const { texts } = await downloadExport(page);
    expect([...texts.keys()].sort()).toEqual([...original.keys()].sort());
    for (const [file, text] of original) expect(texts.get(file), file).toBe(text);
  };

  await importFolder(page, 19, shelvedVault);
  const admin = adminClient();
  const workspaceId = await workspaceIdOf(signedIn.id);
  const plain = { inbox: false, type: null, source: null, from: null, tags: [] as string[] };
  const book = "How To Take Smart Notes";
  const shelved = {
    notes: {
      "Loose thought": { ...plain, kind: null, inbox: true, tags: ["mastery"] },
      Kickoff: { ...plain, kind: null, inbox: true },
      [book]: { ...plain, kind: "source", type: "book", tags: ["productivity"] },
      "On habits": { ...plain, kind: "source", type: "article" },
      "Ship 30": { ...plain, kind: "source", type: "course" },
      "The long run": { ...plain, kind: "source", type: "podcast" },
      "Deep focus": { ...plain, kind: "source", type: "video" },
      "Notes compound": { ...plain, kind: "idea", source: book, from: book, tags: ["action-biased", "mastery", "productivity"] },
      "Start before you are ready": { ...plain, kind: "quote", source: "Tim Ferriss", tags: ["action-biased"] },
      "What is enough": { ...plain, kind: "question", source: "Ahrens", from: book, tags: ["mastery"] },
      "The first draft": { ...plain, kind: "story" },
      "Two pages a day": { ...plain, kind: "experiment" },
      "Write every day": { ...plain, kind: "atomic_essay", tags: ["productivity"] },
    },
    links: [
      `${book} ↔ Notes compound`,
      `${book} ↔ What is enough`,
      "Notes compound ↔ Start before you are ready",
      "Notes compound ↔ Two pages a day",
      "Notes compound ↔ Write every day",
    ],
    texts: [...original.keys()].filter((file) => /Tags\/|Templates\//.test(file)).sort(),
    tags: ["action-biased", "mastery", "productivity", "unused"],
  };
  expect(await shelvesOf(workspaceId)).toEqual(shelved);
  await unchanged();

  // A tag renamed on the Tags page takes its file, and every link to it, along: the vault goes out the same but for the name.
  await page.goto("/tags");
  await page.getByRole("link", { name: "mastery", exact: true }).press("e");
  await page.getByRole("textbox", { name: "Rename mastery" }).fill("craft");
  const renamed = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/tags");
  await page.keyboard.press("Enter");
  await renamed;
  await page.goto("/export");
  expect(Object.fromEntries((await downloadExport(page)).texts)).toEqual(
    Object.fromEntries(
      [...original].map(([file, text]) => [
        file.replace("Tags/mastery.md", "Tags/craft.md"),
        file.endsWith("Tags/mastery.md") ? text : text.replaceAll("mastery", "craft"),
      ]),
    ),
  );

  // The same vault as the old import left it: every file a note, an idea, linked to its tag files.
  // Marked sorted for now, so the pages opened below do not sort it before the writer's changes are in.
  for (const table of ["notes", "vault_texts", "tags"] as const) {
    const { error } = await admin.from(table).delete().eq("workspace_id", workspaceId);
    if (error) throw error;
  }
  const title = (file: string) => file.split("/").pop()!.replace(/\.md$/, "");
  const old = await admin
    .from("notes")
    .insert(
      [...original].map(([file, text]) => {
        const front = /^---\n([\s\S]*?)\n---\n/.exec(text);
        return {
          workspace_id: workspaceId,
          created_by: signedIn.id,
          title: title(file),
          body: front ? text.slice(front[0].length) : text,
          frontmatter: front ? front[1] : null,
          kind: "idea",
          in_inbox: false,
          source_path: file,
          sorted_at: new Date().toISOString(),
        };
      }),
    )
    .select("id, title, body, updated_at");
  if (old.error) throw old.error;
  const idOf = new Map(old.data.map((note) => [note.title, note.id]));
  const pairs = new Set(
    old.data.flatMap((note) =>
      [...note.body.matchAll(/\[\[([^\]|]+)/g)].flatMap(([, target]) => {
        const other = idOf.get(target.split("/").pop()!);
        return other ? [[note.id, other].sort().join(" ")] : [];
      }),
    ),
  );
  const linked = await admin.from("note_links").insert(
    [...pairs].map((pair) => ({ workspace_id: workspaceId, note_a: pair.split(" ")[0], note_b: pair.split(" ")[1] })),
  );
  if (linked.error) throw linked.error;

  // What the writer set by hand since: a kind, a source, and a tag file gathered into an essay, a tag on a template.
  const set = async (name: string, fields: { kind?: string; source?: string }) => {
    const { error } = await admin.from("notes").update(fields).eq("id", idOf.get(name)!);
    if (error) throw error;
  };
  await set("The first draft", { kind: "question" });
  await set("On habits", { source: "A friend" });
  const piece = await admin.from("pieces").insert({ workspace_id: workspaceId, created_by: signedIn.id }).select("id").single();
  if (piece.error) throw piece.error;
  const gathered = await admin
    .from("piece_notes")
    .insert({ workspace_id: workspaceId, piece_id: piece.data.id, note_id: idOf.get("unused")! });
  if (gathered.error) throw gathered.error;

  const own = await admin.from("tags").insert({ workspace_id: workspaceId, name: "mine" }).select("id").single();
  if (own.error) throw own.error;
  const tagged = await admin
    .from("note_tags")
    .insert({ workspace_id: workspaceId, note_id: idOf.get("Primitive")!, tag_id: own.data.id });
  if (tagged.error) throw tagged.error;

  // Notes left open elsewhere while the sort moves them under the page: what is typed there is still kept.
  const stale = await Promise.all(
    ["Deep focus", "Loose thought"].map(async (name) => {
      const tab = await page.context().newPage();
      await tab.goto(`/notes/${idOf.get(name)}`);
      await expect(tab.getByRole("textbox", { name: "Body" })).toBeVisible();
      await tab.waitForLoadState("networkidle");
      return { name, tab };
    }),
  );

  // Not sorted yet, as the owner's vault was, with a place kept on the graph for a tag file and for a note.
  const places = await admin.from("map_places").insert(
    ["unused", "Notes compound"].map((name) => ({ workspace_id: workspaceId, note_id: idOf.get(name)!, x: 1, y: 1 })),
  );
  if (places.error) throw places.error;
  const waiting = await admin.from("notes").update({ sorted_at: null }).eq("workspace_id", workspaceId);
  if (waiting.error) throw waiting.error;

  // Nothing is pressed: the first pages opened sort it, two at once, and neither shows it unsorted.
  const second = await page.context().newPage();
  await Promise.all([page.goto("/import"), second.goto("/notecards")]);
  const result = page.getByRole("region", { name: "Your vault, sorted" });
  await expect(row(result, "Tag files")).toHaveText("3, now tags");
  await expect(row(result, "Sources")).toHaveText("5");
  await expect(row(result, "In the inbox")).toHaveText("4");
  await expect(result.getByRole("list", { name: "Tag files and templates in the inbox" }).getByRole("listitem")).toHaveText(["Primitive", "unused"]);
  await expect(page.getByRole("button", { name: /sort/i })).toHaveCount(0);
  for (const tab of [page, second]) await expect(tab.getByRole("alert").filter({ hasText: "could not be sorted" })).toHaveCount(0);
  // No tag file or template is listed as a primitive, and the graph is to be laid out again.
  const listed = second.getByRole("main").getByRole("link", { name: "Notes compound" });
  await expect(listed).toBeVisible();
  for (const name of ["unused", "Primitive", "mastery", "Book"]) {
    await expect(second.getByRole("main").getByRole("link", { name, exact: true })).toHaveCount(0);
  }
  await second.close();
  expect((await admin.from("map_places").select("id").eq("workspace_id", workspaceId)).data).toEqual([]);

  const resorted = await shelvesOf(workspaceId);
  expect(resorted).toEqual({
    ...shelved,
    notes: {
      ...shelved.notes,
      "The first draft": { ...plain, kind: "question" },
      "On habits": { ...plain, kind: "source", type: "article", source: "A friend" },
      // What had to stay a note waits in the inbox, and is not a primitive.
      unused: { ...plain, kind: "idea", inbox: true },
      Primitive: { ...plain, kind: "idea", inbox: true, tags: ["mastery", "mine"] },
    },
    texts: shelved.texts.filter((file) => !/(unused|Primitive)\.md$/.test(file)),
    tags: ["action-biased", "mastery", "mine", "productivity", "unused"],
  });
  const words = await admin.from("notes").select("id, title, body, updated_at").eq("workspace_id", workspaceId);
  for (const note of words.data!) expect(note, note.title).toEqual(old.data.find((one) => one.id === note.id));

  // Each was opened showing only its words; what is typed goes after the lines its file opens with.
  const typed = "Kept while it moved.";
  const bodyBefore = (name: string) => old.data.find((one) => one.id === idOf.get(name)!)!.body;
  for (const { name, tab } of stale) {
    await tab.getByRole("textbox", { name: "Body" }).click();
    await tab.keyboard.press("ControlOrMeta+End");
    await tab.keyboard.type(typed);
    await expect
      .poll(async () => (await admin.from("notes").select("body").eq("id", idOf.get(name)!).single()).data?.body)
      .toBe(bodyBefore(name) + typed);
    // Let go of once the server has answered; closed sooner, the next page would send them again.
    await expect.poll(() => tab.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("hone:note:")))).toEqual([]);
    await tab.close();
  }
  expect((await shelvesOf(workspaceId)).notes).toEqual(resorted.notes);
  for (const { name } of stale) {
    const reset = await admin.from("notes").update({ body: bodyBefore(name) }).eq("id", idOf.get(name)!);
    if (reset.error) throw reset.error;
  }

  // Opened again there is nothing left to sort, and only what was set by hand differs on the way out.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Import a vault" })).toBeVisible();
  expect((await shelvesOf(workspaceId)).notes).toEqual(resorted.notes);
  await set("The first draft", { kind: "story" });
  await admin.from("note_tags").delete().eq("tag_id", own.data.id);
  original.set("2. 🌊 Source/Articles/On habits.md", "---\nsource: A friend\n---\n# On habits\n");
  await unchanged();
});

test("A22 a vault note's day, tags, repeated title and Source section stay off its page and in its file: its words are edited, a tag added and taken off and its source changed, and it goes back out with only those changes", async ({
  page,
  signedIn,
}) => {
  const original = filesIn(ownerVault);
  original.delete(".obsidian/app.json");
  const file = "3. 🧱 Primitives/Stories/Woman who searched for herself.md";
  const exported = async (expected: string) => {
    await page.goto("/export");
    const { texts } = await downloadExport(page);
    expect([...texts.keys()].sort()).toEqual([...original.keys()].sort());
    for (const [name, text] of original) expect(texts.get(name), name).toBe(name === file ? expected : text);
  };

  await importFolder(page, 4, ownerVault);
  const admin = adminClient();
  const workspaceId = await workspaceIdOf(signedIn.id);
  const stored = async () =>
    (await admin.from("notes").select("id, body, source, source_id").eq("workspace_id", workspaceId).eq("title", "Woman who searched for herself").single()).data!;
  const { id } = await stored();
  // What the vault put round each note's words is read from the file as it comes in, the inbox's notes too: nothing typed later, on any surface, is taken for it.
  const shapes = (await admin.from("notes").select("scaffold, in_inbox").eq("workspace_id", workspaceId).not("source_path", "is", null)).data!;
  expect(shapes.filter((note) => note.scaffold === null)).toEqual([]);
  expect((await admin.from("notes").select("scaffold").eq("id", id).single()).data?.scaffold).toBe("date,tags,title+source");
  const wakingUp = (await admin.from("notes").select("id").eq("workspace_id", workspaceId).eq("title", "Waking Up").single()).data!.id;
  // The closing Source section was read, and names the one source it clearly means.
  expect(await stored()).toMatchObject({
    body: original.get(file),
    source: "Sam Harris on Tim Ferriss podcast #599 as a sample of his Waking Up podcast",
    source_id: wakingUp,
  });

  // The page shows the words alone; the day, the tags and the source are said once, where they belong.
  const open = async () => {
    await page.goto(`/notes/${id}`);
    await page.waitForLoadState("networkidle");
  };
  await open();
  const words = page.getByRole("textbox", { name: "Body" });
  const visible =
    "# 🦉 Lesson of the story\nWhat you are looking for is the one who is looking.\n\n# 🗣️ Story\nA woman runs through the village asking who has seen her head.";
  await expect.poll(() => markdownOf(words)).toBe(visible);
  const about = page.getByRole("group", { name: "About this primitive" });
  await expect(about.getByRole("button", { name: "Kind: Story" })).toBeVisible();
  await expect(about.getByRole("link", { name: "Waking Up" })).toHaveAttribute("href", `/notes/${wakingUp}`);
  await expect(about.getByText("24 July 2022")).toBeVisible();
  await expect(page.getByRole("list", { name: "Tags" }).getByRole("link")).toHaveText(["growth", "mindfulness"]);
  // Reading changed nothing.
  await exported(original.get(file)!);

  // Words typed at the end go before the hidden Source section, and a tag made here is written on the Tags line as the vault writes one.
  await open();
  await words.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Kept.");
  await page.getByRole("button", { name: "Add a tag" }).click();
  await page.getByRole("combobox", { name: "Tags" }).fill("calm");
  await page.getByRole("option", { name: "Create “calm”" }).click();
  await page.keyboard.press("Escape");
  const edited = original
    .get(file)!
    .replace("seen her head.", "seen her head. Kept.")
    .replace("[[mindfulness|#mindfulness]]", "[[mindfulness|#mindfulness]], [[calm|#calm]]");
  await expect.poll(async () => (await stored()).body).toBe(edited);
  await expect.poll(async () => (await admin.from("note_tags").select("tags(name)").eq("note_id", id)).data?.length).toBe(3);
  await exported(edited);

  // A tag taken off leaves the line, and a source picked from the writer's own is written as a link to it.
  await open();
  await expect.poll(() => markdownOf(words)).toBe(`${visible} Kept.`);
  await page.getByRole("button", { name: "Remove growth" }).click();
  await about.getByRole("button", { name: "Change source" }).click();
  await page.getByRole("combobox", { name: "Source" }).fill("waking");
  await page.getByRole("option", { name: "Waking Up" }).click();
  const changed = edited
    .replace("[[growth|#growth]], ", "")
    .replace("Sam Harris on Tim Ferriss podcast #599 as a sample of his Waking Up podcast", "[[Waking Up]]");
  await expect.poll(async () => (await stored()).body).toBe(changed);
  await expect.poll(async () => (await stored()).source).toBe("Waking Up");
  await expect.poll(async () => (await admin.from("note_tags").select("tag_id").eq("note_id", id)).data?.length).toBe(2);
  await exported(changed);

  // Opened again, the page still shows only the words.
  await open();
  await expect.poll(() => markdownOf(words)).toBe(`${visible} Kept.`);
  await expect(about.getByRole("link", { name: "Waking Up" })).toBeVisible();

  // A line the writer types at the top, even in the very form of the vault's own, is their words: kept, and still in view after a reload.
  await words.click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.type("Tags: [[growth]] are a thing I think about");
  await page.keyboard.press("Enter");
  const typedOnTop = changed.replace("# 🦉 Lesson", "Tags: [[growth]] are a thing I think about\n# 🦉 Lesson");
  await expect.poll(async () => (await stored()).body).toBe(typedOnTop);
  expect((await admin.from("notes").select("scaffold").eq("id", id).single()).data?.scaffold).toBe("date,tags,title+source");
  await open();
  await expect.poll(() => markdownOf(words)).toBe(`Tags: [[growth]] are a thing I think about\n${visible} Kept.`);
  await exported(typedOnTop);
});
