import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

import { adminClient, createAccount, deleteAccount, expect, test } from "./support/accounts";
import { imageBucket, onePixelPng } from "./support/images";
import { seedLinks, seedNotes, workspaceIdOf } from "./support/notes";
import { importFolder, row, sampleVault } from "./support/vault";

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
async function downloadExport(page: Page, notes: number) {
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: `Download ${notes} notes` }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("hone-notes.zip");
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
    .select("id, title, kind, body, note_tags(tags(name))")
    .eq("workspace_id", workspaceId);
  const links = await admin.from("note_links").select("note_a, note_b").eq("workspace_id", workspaceId);
  if (notes.error) throw notes.error;
  if (links.error) throw links.error;

  const titleOf = new Map(notes.data.map((note) => [note.id, note.title]));
  return {
    notes: notes.data
      .map(({ title, kind, body, note_tags }) => ({
        title,
        kind,
        body,
        tags: note_tags
          .flatMap((row) => row.tags)
          .map((tag) => tag.name.toLowerCase())
          .sort(),
      }))
      .sort((a, b) => a.title.localeCompare(b.title)),
    links: links.data.map((link) => [titleOf.get(link.note_a), titleOf.get(link.note_b)].sort().join(" ↔ ")).sort(),
  };
}

test("importing the sample vault and exporting it gives back the same notes, tags and links", async ({ page, signedIn }) => {
  void signedIn;
  await importFolder(page, 4);

  await page.goto("/notecards");
  await page.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menuitem", { name: "Export notes" }).click();
  await expect(page).toHaveURL("/export");
  await expect(page.getByRole("heading", { name: "Export notes", level: 1 })).toBeVisible();

  const summary = page.getByRole("region", { name: "What will go out" });
  await expect(row(summary, "Notes")).toHaveText("4");
  await expect(row(summary, "Tags")).toHaveText("5");
  await expect(row(summary, "Links")).toHaveText("4");
  await expect(row(summary, "Different from the vault")).toHaveText("0");
  await expect(page.getByRole("list", { name: "Differences" })).toHaveCount(0);

  const { texts: exported, images } = await downloadExport(page, 4);
  expect(images.size).toBe(0);
  const original = filesIn(sampleVault);
  const notes = [...original.keys()].filter((file) => file.endsWith(".md")).sort();
  // Only the files the import listed as not brought in stay behind.
  expect([...original.keys()].filter((file) => !notes.includes(file)).sort()).toEqual([
    ".obsidian/app.json",
    "ideas/diagram.png",
  ]);
  expect([...exported.keys()].sort()).toEqual(notes);
  for (const file of notes) expect(exported.get(file), file).toBe(original.get(file));
});

test("lists every difference, and the export imported again gives back the same notes, tags and links", async ({
  page,
  signedIn,
}, testInfo) => {
  await importFolder(page, 4);
  const admin = adminClient();
  const workspaceId = await workspaceIdOf(signedIn.id);

  // Made in Hone: a note with a title no file name can hold and a tag with a
  // space, a note that spells an existing tag in capitals in its text, a tag
  // added to an imported note, a tag on no note, a link made with Tie it back,
  // and a capture still in the inbox, untitled, with a photo.
  const [made, alpha, capture] = await seedNotes(signedIn.id, [
    { title: "What? Why", kind: "story", body: "Made in Hone.\n", tags: ["new tag"] },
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
  await page.getByRole("combobox", { name: "What does this remind you of?" }).fill("Welc");
  await page.getByRole("option", { name: "Welcome", exact: true }).click();
  const tieItBack = page.getByRole("region", { name: "Tie it back" });
  await expect(tieItBack.getByRole("list", { name: "Linked notes" }).getByRole("link", { name: "Welcome" })).toBeVisible();
  // The link shows before it is saved, so the workspace is read once it has landed.
  await expect.poll(async () => (await workspaceAsWritten(signedIn.id)).links).toContain("Welcome ↔ What? Why");
  const before = await workspaceAsWritten(signedIn.id);

  await page.goto("/export");
  const summary = page.getByRole("region", { name: "What will go out" });
  await expect(row(summary, "Notes")).toHaveText("7, 3 made in Hone");
  await expect(row(summary, "Tags")).toHaveText("7, 1 on no note left out");
  await expect(row(summary, "Images")).toHaveText("1");
  await expect(row(summary, "Different from the vault")).toHaveText("7");
  const differences = page.getByRole("list", { name: "Differences" }).getByRole("listitem");
  await expect(differences).toHaveText([
    /^WorkspaceTags on no note aren’t exported: alpha\. A vault keeps tags only on notes\.$/,
    /^WorkspaceTag “Writing” comes back as “WRITING”: Alpha is the first note to write it that way\.$/,
    /^Alpha\.mdMade in Hone\.$/,
    /^Habits\.mdFrontmatter: tags updated\.$/,
    new RegExp(
      [
        "^Seen by the river\\.md",
        "Made in Hone\\.",
        "In the inbox: it comes back filed as an idea\\.",
        "1 image saved in attachments/ and embedded at the end\\. An import does not bring images back yet\\.$",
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
  expect([...images.keys()]).toEqual([`attachments/${photo}`]);
  expect(Buffer.from(images.get(`attachments/${photo}`)!)).toEqual(onePixelPng());
  expect(exported.get("What- Why.md")).toBe("---\ntitle: What? Why\ntags:\n  - new-tag\nkind: story\n---\nMade in Hone.\n");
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

test("a second account's export holds none of the first account's notes", async ({ page, signedIn }) => {
  void signedIn;
  const first = await createAccount();
  try {
    const [note, other] = await seedNotes(first.id, [
      { title: "Not yours", kind: "idea", body: "Private." },
      { title: "Also not yours", kind: "idea" },
    ]);
    await seedLinks(first.id, [[note, other]]);

    await page.goto("/export");
    await expect(page.getByText("There are no notes to export yet.")).toBeVisible();
  } finally {
    await deleteAccount(first.id);
  }
});
