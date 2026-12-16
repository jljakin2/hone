import type { Page } from "@playwright/test";

import { adminClient, expect, test } from "./support/accounts";
import { workspaceIdOf } from "./support/notes";
import { chooseFolder, importFolder, row } from "./support/vault";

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
    .select("id, source_path, title, kind, in_inbox, body, frontmatter, note_tags(tags(name))")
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

const importVault = (page: Page) => importFolder(page, 4);

test("shows what a vault will bring in before anything is saved", async ({ page, signedIn }) => {
  await page.goto("/notecards");
  await page.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menuitem", { name: "Import notes" }).click();
  await expect(page).toHaveURL("/import");
  await expect(page.getByRole("heading", { name: "Import notes", level: 1 })).toBeVisible();

  await chooseFolder(page);
  const preview = page.getByRole("region", { name: "What will come in" });
  await expect(row(preview, "Notes")).toHaveText("4 new");
  await expect(row(preview, "Tags")).toHaveText("5 new");
  await expect(row(preview, "Links")).toHaveText("4 new");
  await expect(row(preview, "Links to missing files")).toHaveText("2");
  await expect(row(preview, "Not brought in")).toHaveText("2");
  await expect(page.getByRole("button", { name: "Import 4 notes" })).toBeEnabled();

  expect(await counts(signedIn.id)).toEqual({ notes: 0, tags: 0, links: 0 });
});

test("brings in each file as a note with its tags and links", async ({ page, signedIn }) => {
  await importVault(page);

  const result = page.getByRole("region", { name: "Import finished" });
  await expect(row(result, "Notes")).toHaveText("4 brought in");
  await expect(row(result, "Tags")).toHaveText("5 created");
  await expect(row(result, "Links")).toHaveText("4 made");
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

  await page.getByRole("link", { name: "Open Notecards" }).click();
  await page.getByRole("list", { name: "Notes" }).getByRole("link", { name: /Small habits/ }).click();
  const linked = page.getByRole("region", { name: "Tie it back" }).getByRole("list", { name: "Linked notes" });
  await expect(linked.getByRole("link")).toHaveText(["Compounding", "Deep work", "Welcome"]);
});

test("lists links to files that were not in the folder", async ({ page, signedIn }) => {
  void signedIn;
  await page.goto("/import");
  await chooseFolder(page);

  const missing = page.getByRole("list", { name: "Links to missing files" });
  await expect(missing.getByRole("listitem")).toHaveText([/^Deep work.*Gone/, /^Welcome.*Missing note/]);
  const skipped = page.getByRole("list", { name: "Not brought in" });
  await expect(skipped.getByRole("listitem")).toHaveText([/\.obsidian\/.*Hidden folder/, /ideas\/diagram\.png.*Image/]);

  await page.getByRole("button", { name: "Import 4 notes" }).click();
  await expect(page.getByRole("heading", { name: "Import finished" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Links to missing files" }).getByRole("listitem")).toHaveCount(2);
});

test("importing the same folder twice adds nothing and keeps the writer's edits", async ({ page, signedIn }) => {
  await importVault(page);
  const habits = (await importedNotes(signedIn.id))[0];
  await adminClient().from("notes").update({ title: "Habits, edited", body: "Rewritten." }).eq("id", habits.id);
  const before = await counts(signedIn.id);

  await page.getByRole("button", { name: "Import another folder" }).click();
  await chooseFolder(page);
  const preview = page.getByRole("region", { name: "What will come in" });
  await expect(row(preview, "Notes")).toHaveText("0 new, 4 already here");
  await expect(row(preview, "Tags")).toHaveText("0 new");
  await expect(row(preview, "Links")).toHaveText("0 new");
  await expect(page.getByText("Everything in this folder is already here.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Import \d+ notes?$/ })).toHaveCount(0);

  expect(await counts(signedIn.id)).toEqual(before);
  const after = (await importedNotes(signedIn.id))[0];
  expect(after).toMatchObject({ title: "Habits, edited", body: "Rewritten." });
});
