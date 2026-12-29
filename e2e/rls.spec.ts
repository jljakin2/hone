import { createHash, randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  adminClient,
  anonClient,
  createAccount,
  deleteAccount,
  expect,
  linkCookiesOf,
  signInAs,
  test,
  type Account,
} from "./support/accounts";
import { readSnapshots } from "../src/lib/notes/snapshot";
import { signEmbeds } from "../src/lib/vault/embeds";

import { imageBucket, imageFilesUnder, onePixelPng, removeImageFiles, vaultFileBucket } from "./support/images";
import { seedNotes, workspaceIdOf } from "./support/notes";

// Row-level security and the database's own rules, with no browser. One pair
// of accounts for the whole file: the first holds one row of every kind, made
// through the API as the app makes it, and the second tries to reach them.

const tables = [
  "workspaces",
  "workspace_members",
  "notes",
  "tags",
  "note_tags",
  "note_links",
  "link_dismissals",
  "link_asks",
  "link_picks",
  "link_ask_days",
  "note_images",
  "link_previews",
  "vault_files",
  "vault_texts",
  "pieces",
  "piece_ideas",
  "piece_notes",
  "piece_tags",
  "piece_links",
  "board_cards",
  "board_arrows",
  "piece_paragraphs",
  "paragraph_sentences",
  "sentence_tries",
  "map_places",
] as const;

/** Where the app keeps a vault image: fixed by its lower-case path in the vault. */
function vaultFilePath(workspaceId: string, sourcePath: string) {
  return `${workspaceId}/${createHash("sha256").update(sourcePath.toLowerCase()).digest("hex")}.png`;
}

// A link is stored once, with the smaller note id first.
function pair(one: string, other: string) {
  return one < other ? { note_a: one, note_b: other } : { note_a: other, note_b: one };
}

type SentenceState = { id: string; placed: boolean; gap: string; chosen: string; tries: { id: string; body: string }[] };

/**
 * A paragraph of two sentences under an idea: one in the piece and one taken
 * out, each with two tries. `save` builds the arguments of save_paragraph;
 * `seen` is the revision the save was made from.
 */
function draft(under: () => { piece: string; idea: string }) {
  const id = randomUUID();
  const [kept, out] = [randomUUID(), randomUUID()];
  const tries = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const typed = { [tries[0]]: "First try, typed.", [tries[1]]: "Second try, typed." };
  function sentences(chosen = tries[0], edits: Record<string, string> = {}): SentenceState[] {
    const body = (one: string, text: string) => edits[one] ?? text;
    return [
      {
        id: kept,
        placed: true,
        gap: " ",
        chosen,
        tries: [
          { id: tries[0], body: body(tries[0], "First try.") },
          { id: tries[1], body: body(tries[1], "Second try.") },
        ],
      },
      {
        id: out,
        placed: false,
        gap: "",
        chosen: tries[2],
        tries: [
          { id: tries[2], body: "Taken out." },
          { id: tries[3], body: "Out again." },
        ],
      },
    ];
  }
  const save = (state: SentenceState[], seen: number, paragraph = id, piece = under().piece) => ({
    paragraph,
    piece,
    idea: under().idea,
    note: null,
    seen,
    sentences: state,
  });
  return { id, kept, out, tries, typed, sentences, save };
}

test.describe("row-level security and the database's rules", () => {
  // In order, in one worker, so each account signs in once for the whole file.
  test.describe.configure({ mode: "default" });

  let first: Account;
  let second: Account;
  let asFirst: SupabaseClient;
  let asSecond: SupabaseClient;
  let firstWorkspaceId: string;
  let secondWorkspaceId: string;

  // The first account's rows.
  let noteId: string;
  let askTicket: string;
  let tagId: string;
  let firstNotes: string[];
  let secondNotes: string[];
  const seenAt = "2126-01-01T00:00:00+00:00";
  let captureId: string;
  let imagePath: string;
  let vaultImagePath: string;
  const url = "https://example.com/private-reading";
  let pieceId: string;
  let ideaId: string;
  let firstCards: string[];
  const written = draft(() => ({ piece: pieceId, idea: ideaId }));
  const vault = [
    { path: "a.md", title: "Imported A", body: "[[b]]", kind: "idea", tags: ["shared"], frontmatter: "x: 1" },
    { path: "b.md", title: "Imported B", body: "", kind: "idea", tags: [], frontmatter: null },
  ];

  test.beforeAll(async () => {
    first = await createAccount();
    second = await createAccount();
    firstWorkspaceId = await workspaceIdOf(first.id);
    secondWorkspaceId = await workspaceIdOf(second.id);
    firstNotes = await seedNotes(first.id, [
      { title: "First A", kind: "idea" },
      { title: "First B", kind: "idea" },
      { title: "First C", kind: "idea" },
    ]);
    secondNotes = await seedNotes(second.id, [{ title: "Second A", kind: "idea" }]);

    asFirst = anonClient();
    await signInAs(asFirst, first);
    asSecond = anonClient();
    await signInAs(asSecond, second);

    // A note with a tag.
    const note = await asFirst
      .from("notes")
      .insert({
        workspace_id: firstWorkspaceId,
        title: "Private note",
        kind: "idea",
        in_inbox: false,
        source: "Private book",
        source_page: "42",
      })
      .select("id")
      .single();
    if (note.error) throw note.error;
    noteId = note.data.id;
    const tag = await asFirst.from("tags").insert({ workspace_id: firstWorkspaceId, name: "private" }).select("id").single();
    if (tag.error) throw tag.error;
    tagId = tag.data.id;
    const tagged = await asFirst.from("note_tags").insert({ note_id: noteId, tag_id: tagId, workspace_id: firstWorkspaceId });
    if (tagged.error) throw tagged.error;

    // A link between two notes.
    const link = await asFirst.from("note_links").insert({ ...pair(firstNotes[0], firstNotes[1]), workspace_id: firstWorkspaceId });
    if (link.error) throw link.error;

    // A suggested link the first account dismissed.
    const dismissal = await asFirst
      .from("link_dismissals")
      .insert({ note_id: firstNotes[0], dismissed_id: firstNotes[2], workspace_id: firstWorkspaceId });
    if (dismissal.error) throw dismissal.error;

    // A note the first account left unlinked.
    const left = await asFirst.from("notes_left_unlinked").insert({ note_id: firstNotes[2], workspace_id: firstWorkspaceId });
    if (left.error) throw left.error;

    // What a model picked for one of its notes, and the count of asks.
    const counted = await asFirst.rpc("take_link_ask", { p_note: noteId });
    if (counted.error) throw counted.error;
    expect(counted.data).toEqual(expect.any(String));
    askTicket = counted.data;
    const picked = await asFirst.rpc("save_link_picks", { p_note: noteId, p_hash: "first", p_seen_at: seenAt, p_picks: [firstNotes[1]] });
    if (picked.error) throw picked.error;

    // A capture: an untitled note, a photo in it, and a preview of a link it holds.
    const capture = await asFirst
      .from("notes")
      .insert({ workspace_id: firstWorkspaceId, title: "", body: `A private thought ${url}`, in_inbox: true })
      .select("id")
      .single();
    if (capture.error) throw capture.error;
    captureId = capture.data.id;
    imagePath = `${firstWorkspaceId}/${captureId}/photo.png`;
    const upload = await asFirst.storage.from(imageBucket).upload(imagePath, onePixelPng(), { contentType: "image/png" });
    if (upload.error) throw upload.error;
    const image = await asFirst.from("note_images").insert({
      workspace_id: firstWorkspaceId,
      note_id: captureId,
      storage_path: imagePath,
      content_type: "image/png",
      byte_size: onePixelPng().byteLength,
      width: 1,
      height: 1,
    });
    if (image.error) throw image.error;
    const preview = await asFirst
      .from("link_previews")
      .insert({ workspace_id: firstWorkspaceId, url, title: "Private reading", site_name: "Example" });
    if (preview.error) throw preview.error;

    // A piece with an idea and a gathered note, and a paragraph under the idea.
    const piece = await asFirst
      .from("pieces")
      .insert({ workspace_id: firstWorkspaceId, claim: "Private claim", brain_dump: "Private brain dump" })
      .select("id")
      .single();
    if (piece.error) throw piece.error;
    pieceId = piece.data.id;
    const idea = await asFirst
      .from("piece_ideas")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, body: "Private idea", position: 0 })
      .select("id")
      .single();
    if (idea.error) throw idea.error;
    ideaId = idea.data.id;
    const gathered = await asFirst.from("piece_notes").insert({ piece_id: pieceId, note_id: firstNotes[0], workspace_id: firstWorkspaceId });
    if (gathered.error) throw gathered.error;
    const paragraph = await asFirst.rpc("save_paragraph", written.save(written.sentences(written.tries[0], written.typed), 0));
    if (paragraph.error) throw paragraph.error;

    // The idea and the gathered note on the board, joined by an arrow.
    const placed = await asFirst
      .from("board_cards")
      .insert([
        { piece_id: pieceId, workspace_id: firstWorkspaceId, idea_id: ideaId, x: 0, y: 0 },
        { piece_id: pieceId, workspace_id: firstWorkspaceId, note_id: firstNotes[0], x: 300, y: 0 },
      ])
      .select("id");
    if (placed.error) throw placed.error;
    firstCards = placed.data.map((card) => card.id);
    const arrow = await asFirst
      .from("board_arrows")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, from_card: firstCards[0], to_card: firstCards[1] });
    if (arrow.error) throw arrow.error;

    // A note and the piece, each with its place on the map.
    const mapped = await asFirst.rpc("save_map_places", {
      p_workspace_id: firstWorkspaceId,
      p_places: [
        { note_id: noteId, x: 10, y: 20 },
        { piece_id: pieceId, x: 30, y: 40 },
      ],
    });
    if (mapped.error) throw mapped.error;

    // Two imported notes.
    const imported = await asFirst.rpc("import_vault_notes", { p_workspace_id: firstWorkspaceId, p_notes: vault });
    if (imported.error) throw imported.error;
    expect(imported.data).toEqual({ notes: 2, tags: 1 });

    // A tag file from the vault, kept as the import keeps it.
    const kept = await asFirst.rpc("import_vault_texts", { p_workspace_id: firstWorkspaceId, p_texts: [tagFile] });
    if (kept.error) throw kept.error;
    expect(kept.data).toEqual({ texts: 1, tags: 1 });

    // An image from the vault, sent and recorded as the import does.
    vaultImagePath = vaultFilePath(firstWorkspaceId, "img/Diagram.png");
    const sent = await asFirst.storage
      .from(vaultFileBucket)
      .upload(vaultImagePath, onePixelPng(), { contentType: "image/png", upsert: false });
    if (sent.error) throw sent.error;
    const recorded = await asFirst.rpc("import_vault_files", {
      p_workspace_id: firstWorkspaceId,
      p_files: [vaultFile(vaultImagePath)],
    });
    if (recorded.error) throw recorded.error;
    expect(recorded.data).toBe(1);
  });

  const tagFile = { path: "Tags/calm.md", shelf: "tag", title: "calm", body: "", frontmatter: 'Aliases: [ "#calm" ]', tag: "calm" };
  const nothingToSort = { tags: [], texts: [], notes: [], sources: [] };

  const vaultFile = (storagePath: string, path = "img/Diagram.png") => ({
    path,
    storagePath,
    type: "image/png",
    bytes: onePixelPng().byteLength,
    width: 1,
    height: 1,
  });

  test.afterAll(async () => {
    const workspaces = [firstWorkspaceId, secondWorkspaceId].filter(Boolean);
    await removeImageFiles(workspaces);
    await Promise.all([first, second].filter(Boolean).map((a) => deleteAccount(a.id)));
    if (!workspaces.length) return;

    const admin = adminClient();
    for (const table of tables) {
      const { count } = await admin
        .from(table)
        .select("*", { count: "exact", head: true })
        .in(table === "workspaces" ? "id" : "workspace_id", workspaces);
      expect(count, table).toBe(0);
    }
    expect(await imageFilesUnder(workspaces)).toEqual([]);
  });

  test("R1 the first account reads its own row in every table and moves a card on its board", async () => {
    const workspaces = await asFirst.from("workspaces").select("id");
    expect(workspaces.data).toEqual([{ id: firstWorkspaceId }]);
    const members = await asFirst.from("workspace_members").select("workspace_id, user_id");
    expect(members.data).toEqual([{ workspace_id: firstWorkspaceId, user_id: first.id }]);

    const notes = await asFirst.from("notes").select("id, note_tags(tag_id)").eq("id", noteId);
    expect(notes.data).toEqual([{ id: noteId, note_tags: [{ tag_id: tagId }] }]);
    const links = await asFirst.from("note_links").select("note_a, note_b");
    expect(links.data).toEqual([pair(firstNotes[0], firstNotes[1])]);
    const dismissals = await asFirst.from("link_dismissals").select("note_id, dismissed_id");
    expect(dismissals.data).toEqual([{ note_id: firstNotes[0], dismissed_id: firstNotes[2] }]);
    const picks = await asFirst.from("link_picks").select("note_id, picked_id");
    expect(picks.data).toEqual([{ note_id: noteId, picked_id: firstNotes[1] }]);
    const days = await asFirst.from("link_ask_days").select("asks");
    expect(days.data).toEqual([{ asks: 1 }]);

    const capture = await asFirst.from("notes").select("id, title").eq("id", captureId);
    expect(capture.data).toEqual([{ id: captureId, title: "" }]);
    const images = await asFirst.from("note_images").select("storage_path");
    expect(images.data).toEqual([{ storage_path: imagePath }]);
    const previews = await asFirst.from("link_previews").select("title");
    expect(previews.data).toEqual([{ title: "Private reading" }]);
    expect((await asFirst.storage.from(imageBucket).createSignedUrl(imagePath, 60)).error).toBeNull();
    expect((await asFirst.storage.from(imageBucket).download(imagePath)).error).toBeNull();

    const pieces = await asFirst.from("pieces").select("claim, piece_ideas(body), piece_notes(note_id)").eq("id", pieceId);
    expect(pieces.data).toEqual([
      { claim: "Private claim", piece_ideas: [{ body: "Private idea" }], piece_notes: [{ note_id: firstNotes[0] }] },
    ]);
    const paragraphs = await asFirst.from("piece_paragraphs").select("id").eq("id", written.id);
    expect(paragraphs.data).toEqual([{ id: written.id }]);
    const tries = await asFirst.from("sentence_tries").select("body").eq("sentence_id", written.kept).order("position");
    expect(tries.data).toEqual([{ body: "First try, typed." }, { body: "Second try, typed." }]);

    const paths = await asFirst.from("notes").select("source_path").not("source_path", "is", null).order("source_path");
    expect(paths.data).toEqual([{ source_path: "a.md" }, { source_path: "b.md" }]);

    const board = await asFirst.from("board_arrows").select("from_card, to_card").eq("piece_id", pieceId);
    expect(board.data).toEqual([{ from_card: firstCards[0], to_card: firstCards[1] }]);

    // Placing a card is work on the piece, so the piece moves up the list.
    const fresh = await asFirst.from("pieces").insert({ workspace_id: firstWorkspaceId }).select("id, updated_at").single();
    if (fresh.error) throw fresh.error;
    const freshIdea = await asFirst
      .from("piece_ideas")
      .insert({ piece_id: fresh.data.id, workspace_id: firstWorkspaceId, body: "Placed", position: 0 })
      .select("id")
      .single();
    if (freshIdea.error) throw freshIdea.error;
    const ideaAdded = await asFirst.from("pieces").select("updated_at").eq("id", fresh.data.id).single();
    const card = await asFirst
      .from("board_cards")
      .insert({ piece_id: fresh.data.id, workspace_id: firstWorkspaceId, idea_id: freshIdea.data.id, x: 0, y: 0 });
    expect(card.error).toBeNull();
    const placed = await asFirst.from("pieces").select("updated_at").eq("id", fresh.data.id).single();
    expect(placed.data!.updated_at > ideaAdded.data!.updated_at).toBe(true);
    await adminClient().from("pieces").delete().eq("id", fresh.data.id);

    // So is moving one.
    const before = await asFirst.from("pieces").select("updated_at").eq("id", pieceId).single();
    const moved = await asFirst.from("board_cards").update({ x: 40, y: 80 }).eq("id", firstCards[0]).select("x, y");
    expect(moved.data).toEqual([{ x: 40, y: 80 }]);
    const after = await asFirst.from("pieces").select("updated_at").eq("id", pieceId).single();
    expect(after.data!.updated_at > before.data!.updated_at).toBe(true);
    // A card's spot changes; what it is does not.
    const swapped = await asFirst.from("board_cards").update({ idea_id: null, note_id: firstNotes[0] }).eq("id", firstCards[0]);
    expect(swapped.error).not.toBeNull();

    // One arrow each way at most, and never from a card to itself.
    const twice = await asFirst
      .from("board_arrows")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, from_card: firstCards[0], to_card: firstCards[1] });
    expect(twice.error).not.toBeNull();
    const itself = await asFirst
      .from("board_arrows")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, from_card: firstCards[0], to_card: firstCards[0] });
    expect(itself.error).not.toBeNull();

    // Only a note gathered for the piece can be a card, and each only once.
    const ungathered = await asFirst
      .from("board_cards")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, note_id: firstNotes[1], x: 0, y: 0 });
    expect(ungathered.error).not.toBeNull();
    const again = await asFirst
      .from("board_cards")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, idea_id: ideaId, x: 0, y: 0 });
    expect(again.error).not.toBeNull();
  });

  test("R2 a signed-out visitor reads nothing in any table, and every function refuses them", async () => {
    const client = anonClient();
    for (const table of tables) {
      const { data } = await client.from(table).select("*");
      expect(data ?? [], table).toEqual([]);
    }
    const listed = await client.storage.from(imageBucket).list(`${firstWorkspaceId}/${captureId}`);
    expect(listed.data ?? []).toEqual([]);

    const calls = [
      client.rpc("import_vault_notes", { p_workspace_id: firstWorkspaceId, p_notes: vault }),
      client.rpc("import_vault_links", { p_workspace_id: firstWorkspaceId, p_links: [["a.md", "b.md"]] }),
      client.rpc("import_vault_files", {
        p_workspace_id: firstWorkspaceId,
        p_files: [vaultFile(vaultFilePath(firstWorkspaceId, "planted.png"), "planted.png")],
      }),
      client.rpc("import_vault_texts", { p_workspace_id: firstWorkspaceId, p_texts: [tagFile] }),
      client.rpc("import_vault_sources", { p_workspace_id: firstWorkspaceId, p_sources: [["a.md", "b.md", "B"]] }),
      client.rpc("sort_vault_notes", { p_workspace_id: firstWorkspaceId, p_sort: nothingToSort }),
      client.rpc("read_vault_sources", { p_workspace_id: firstWorkspaceId, p_sources: [] }),
      client.rpc("start_piece_from_notes", { note_ids: firstNotes.slice(0, 2) }),
      client.rpc("reorder_piece_ideas", { piece: pieceId, idea_ids: [ideaId] }),
      client.rpc("save_paragraph", written.save([], 1)),
      client.rpc("save_map_places", { p_workspace_id: firstWorkspaceId, p_places: [{ note_id: noteId, x: 1, y: 1 }] }),
      client.rpc("suggest_links", { p_note: noteId }),
      client.rpc("order_unlinked_notes", { p_workspace_id: firstWorkspaceId }),
      client.rpc("kept_link_picks", { p_note: noteId }),
      client.rpc("link_candidates", { p_note: noteId }),
      client.rpc("take_link_ask", { p_note: noteId }),
      client.rpc("give_back_link_ask", { p_ticket: askTicket }),
      client.rpc("save_link_picks", { p_note: noteId, p_hash: "x", p_seen_at: seenAt, p_picks: [] }),
      client.rpc("delete_note", { note: noteId }),
      client.rpc("restore_note", { snapshot: { note: { id: randomUUID(), workspace_id: firstWorkspaceId, title: "Planted" } } }),
    ];
    for (const { error } of await Promise.all(calls)) expect(error).not.toBeNull();
  });

  test("R3 a second account cannot read or change the first account's workspace or membership", async () => {
    const read = await asSecond.from("workspaces").select("id").eq("id", firstWorkspaceId);
    expect(read.data).toEqual([]);
    const readMembers = await asSecond.from("workspace_members").select("user_id").eq("workspace_id", firstWorkspaceId);
    expect(readMembers.data).toEqual([]);

    const rename = await asSecond.from("workspaces").update({ name: "Taken" }).eq("id", firstWorkspaceId).select();
    expect(rename.data ?? []).toEqual([]);
    const join = await asSecond.from("workspace_members").insert({ workspace_id: firstWorkspaceId, user_id: second.id });
    expect(join.error).not.toBeNull();
    const remove = await asSecond.from("workspaces").delete().eq("id", firstWorkspaceId).select();
    expect(remove.data ?? []).toEqual([]);
    const removeMember = await asSecond.from("workspace_members").delete().eq("workspace_id", firstWorkspaceId).select();
    expect(removeMember.data ?? []).toEqual([]);

    const after = await adminClient()
      .from("workspaces")
      .select("name, workspace_members(user_id)")
      .eq("id", firstWorkspaceId)
      .single();
    expect(after.data).toEqual({ name: "My workspace", workspace_members: [{ user_id: first.id }] });
  });

  test("R20 in the app, the first account's note, essay and tag are not found for a second account, word for word as an address that never was", async ({ page, baseURL }) => {
    await page.context().addCookies(await linkCookiesOf(second, baseURL!));
    const never = randomUUID();
    // What the page says, in its body, its bar and its tab.
    const shown = async (path: string) => {
      await page.goto(path);
      const gone = page.locator('[data-slot="not-here"]');
      await expect(gone).toBeVisible();
      return { words: await gone.innerText(), bar: await page.locator("[data-page-bar]").innerText(), tab: await page.title() };
    };
    for (const [place, id] of [["notes", noteId], ["pieces", pieceId], ["tags", tagId]]) {
      const theirs = await shown(`/${place}/${id}`);
      expect(theirs.words, place).toContain("is not here");
      expect(theirs, place).toEqual(await shown(`/${place}/${never}`));
    }
  });

  test("R17 a second account cannot read, add, delete or sort the first account's tag files, nor point a note at its sources", async () => {
    const read = await asSecond.from("vault_texts").select("*").eq("workspace_id", firstWorkspaceId);
    expect(read.data).toEqual([]);
    const row = { workspace_id: firstWorkspaceId, source_path: "Tags/planted.md", shelf: "tag", title: "planted" };
    expect((await asSecond.from("vault_texts").insert(row)).error).not.toBeNull();
    const remove = await asSecond.from("vault_texts").delete().eq("workspace_id", firstWorkspaceId).select();
    expect(remove.data ?? []).toEqual([]);
    const planted = await asSecond.rpc("import_vault_texts", {
      p_workspace_id: firstWorkspaceId,
      p_texts: [{ ...tagFile, path: "Tags/planted.md" }],
    });
    expect(planted.error).not.toBeNull();

    // Sorting names notes by id; the first account's are not there for the second.
    const imported = await adminClient().from("notes").select("id, kind").eq("workspace_id", firstWorkspaceId).eq("source_path", "a.md").single();
    const sorted = await asSecond.rpc("sort_vault_notes", {
      p_workspace_id: firstWorkspaceId,
      p_sort: {
        ...nothingToSort,
        texts: [{ id: firstNotes[1], shelf: "template", tag: null }],
        notes: [{ id: imported.data!.id, was: "idea", kind: "quote", inInbox: true, sourceType: null, source: "Taken", tags: [] }],
        sources: [[firstNotes[2], imported.data!.id]],
      },
    });
    expect(sorted.data ?? []).toEqual([]);
    // Nor can it have the first account's notes read for a source: refused for that workspace, and blind to its notes from its own.
    const readTheirs = await asSecond.rpc("read_vault_sources", {
      p_workspace_id: firstWorkspaceId,
      p_sources: [[imported.data!.id, "Taken", firstNotes[2]]],
    });
    expect(readTheirs.error).not.toBeNull();
    const secondWorkspace = (await asSecond.from("workspaces").select("id").single()).data!.id;
    const readFromOwn = await asSecond.rpc("read_vault_sources", {
      p_workspace_id: secondWorkspace,
      p_sources: [[imported.data!.id, "Taken", firstNotes[2]]],
    });
    expect(readFromOwn.data).toBe(0);
    const point = await asSecond.from("notes").update({ source_id: imported.data!.id }).eq("id", secondNotes[0]).select();
    expect(point.error).not.toBeNull();

    const texts = await adminClient().from("vault_texts").select("source_path").eq("workspace_id", firstWorkspaceId);
    expect(texts.data).toEqual([{ source_path: "Tags/calm.md" }]);
    const after = await adminClient().from("notes").select("id, kind, in_inbox, source").in("id", [imported.data!.id, firstNotes[1]]);
    expect(after.data).toHaveLength(2);
    expect(after.data).toContainEqual({ id: imported.data!.id, kind: "idea", in_inbox: false, source: null });
    const unread = await adminClient().from("notes").select("source_id, source_read_at").eq("id", imported.data!.id).single();
    expect(unread.data).toEqual({ source_id: null, source_read_at: null });
  });

  test("R4 a second account cannot read, change, delete or restore the first account's notes, their sources and pages, tags or note tags", async () => {
    for (const table of ["notes", "tags", "note_tags"] as const) {
      const read = await asSecond.from(table).select("*").eq("workspace_id", firstWorkspaceId);
      expect(read.data, table).toEqual([]);
    }

    const edit = await asSecond.from("notes").update({ title: "Taken" }).eq("id", noteId).select();
    expect(edit.data ?? []).toEqual([]);
    const repage = await asSecond.from("notes").update({ source: "Taken", source_page: "1" }).eq("id", noteId).select();
    expect(repage.data ?? []).toEqual([]);
    const pages = await asSecond.from("notes").select("source, source_page").eq("id", noteId);
    expect(pages.data ?? []).toEqual([]);
    const remove = await asSecond.from("notes").delete().eq("id", noteId).select();
    expect(remove.data ?? []).toEqual([]);
    const untag = await asSecond.from("note_tags").delete().eq("note_id", noteId).select();
    expect(untag.data ?? []).toEqual([]);

    const addNote = await asSecond.from("notes").insert({ workspace_id: firstWorkspaceId, title: "Planted" });
    expect(addNote.error).not.toBeNull();
    const addTag = await asSecond.from("tags").insert({ workspace_id: firstWorkspaceId, name: "planted" });
    expect(addTag.error).not.toBeNull();

    // Tagging the first account's note with a tag of the second's own.
    const ownTag = await asSecond.from("tags").insert({ workspace_id: secondWorkspaceId, name: "mine" }).select("id").single();
    expect(ownTag.error).toBeNull();
    const crossTag = await asSecond
      .from("note_tags")
      .insert({ note_id: noteId, tag_id: ownTag.data!.id, workspace_id: secondWorkspaceId });
    expect(crossTag.error).not.toBeNull();

    // Deleting through delete_note, or planting through restore_note, runs as the caller too.
    const taken = await asSecond.rpc("delete_note", { note: noteId });
    expect(taken.error).not.toBeNull();
    const now = new Date().toISOString();
    const plant = (id: string, workspace: string) => ({
      note: { id, workspace_id: workspace, title: "Planted", body: "", kind: "idea", in_inbox: false, created_at: now, updated_at: now },
      tags: [{ tag_id: tagId, created_at: now }],
      links: [{ ...pair(id, firstNotes[2]), created_at: now }],
      images: [],
      pieces: [{ piece_id: pieceId, created_at: now }],
      cards: [],
      arrows: [],
      paragraphs: [],
    });
    for (const id of [noteId, randomUUID()]) {
      const restored = await asSecond.rpc("restore_note", { snapshot: plant(id, firstWorkspaceId) });
      expect(restored.error).not.toBeNull();
    }
    // Restored into its own workspace, it carries none of the first account's tags, links or pieces.
    const ownCopy = randomUUID();
    const planted = await asSecond.rpc("restore_note", { snapshot: plant(ownCopy, secondWorkspaceId) });
    expect(planted.error).toBeNull();
    const copy = await adminClient()
      .from("notes")
      .select("workspace_id, note_tags(tag_id), piece_notes(piece_id)")
      .eq("id", ownCopy)
      .single();
    expect(copy.data).toEqual({ workspace_id: secondWorkspaceId, note_tags: [], piece_notes: [] });
    const copyLinks = await adminClient().from("note_links").select("note_a").or(`note_a.eq.${ownCopy},note_b.eq.${ownCopy}`);
    expect(copyLinks.data).toEqual([]);

    // Moving its own note into the first account's workspace.
    const ownNote = await asSecond.from("notes").insert({ workspace_id: secondWorkspaceId, title: "Mine" }).select("id").single();
    expect(ownNote.error).toBeNull();
    const move = await asSecond.from("notes").update({ workspace_id: firstWorkspaceId }).eq("id", ownNote.data!.id);
    expect(move.error).not.toBeNull();

    const admin = adminClient();
    const after = await admin.from("notes").select("title, source, source_page, note_tags(tags(name))").eq("id", noteId).single();
    expect(after.data).toEqual({
      title: "Private note",
      source: "Private book",
      source_page: "42",
      note_tags: [{ tags: { name: "private" } }],
    });
    const firstTitles = await admin.from("notes").select("title").eq("workspace_id", firstWorkspaceId);
    expect(firstTitles.data!.map((row) => row.title)).not.toContain("Mine");
    const firstTags = await admin.from("tags").select("name").eq("workspace_id", firstWorkspaceId).order("name");
    expect(firstTags.data).toEqual([{ name: "calm" }, { name: "private" }, { name: "shared" }]);
  });

  test("R5 a second account cannot read, add or remove the first account's links", async () => {
    const read = await asSecond.from("note_links").select("note_a");
    expect(read.data).toEqual([]);

    const remove = await asSecond.from("note_links").delete().eq("workspace_id", firstWorkspaceId).select();
    expect(remove.data ?? []).toEqual([]);
    const add = await asSecond.from("note_links").insert({ ...pair(firstNotes[1], firstNotes[2]), workspace_id: firstWorkspaceId });
    expect(add.error).not.toBeNull();
    // Linking its own note to one of the first account's, from either workspace.
    for (const workspace_id of [firstWorkspaceId, secondWorkspaceId]) {
      const cross = await asSecond.from("note_links").insert({ ...pair(secondNotes[0], firstNotes[0]), workspace_id });
      expect(cross.error).not.toBeNull();
    }
    const change = await asSecond
      .from("note_links")
      .update({ note_b: firstNotes[2] })
      .eq("workspace_id", firstWorkspaceId)
      .select();
    expect(change.data ?? []).toEqual([]);

    const after = await adminClient().from("note_links").select("note_a, note_b").eq("workspace_id", firstWorkspaceId);
    expect(after.data).toEqual([pair(firstNotes[0], firstNotes[1])]);
  });

  test("R21 a second account cannot read, add, change or take back the first account's dismissed links, nor be suggested its notes", async () => {
    const read = await asSecond.from("link_dismissals").select("note_id");
    expect(read.data).toEqual([]);

    const remove = await asSecond.from("link_dismissals").delete().eq("workspace_id", firstWorkspaceId).select();
    expect(remove.data ?? []).toEqual([]);
    const change = await asSecond
      .from("link_dismissals")
      .update({ dismissed_id: firstNotes[1] })
      .eq("workspace_id", firstWorkspaceId)
      .select();
    expect(change.data ?? []).toEqual([]);
    const add = await asSecond
      .from("link_dismissals")
      .insert({ note_id: firstNotes[1], dismissed_id: firstNotes[2], workspace_id: firstWorkspaceId });
    expect(add.error).not.toBeNull();
    // Its own note with one of the first account's, either way round, from either workspace.
    for (const workspace_id of [firstWorkspaceId, secondWorkspaceId]) {
      for (const [note_id, dismissed_id] of [
        [secondNotes[0], firstNotes[0]],
        [firstNotes[0], secondNotes[0]],
      ]) {
        const cross = await asSecond.from("link_dismissals").insert({ note_id, dismissed_id, workspace_id });
        expect(cross.error).not.toBeNull();
      }
    }

    // The first account is suggested its own note two links away; the second is suggested nothing by the same call.
    const admin = adminClient();
    const far = await admin.from("note_links").insert({ ...pair(firstNotes[1], firstNotes[2]), workspace_id: firstWorkspaceId });
    expect(far.error).toBeNull();
    const undone = await asFirst.from("link_dismissals").delete().eq("note_id", firstNotes[0]);
    expect(undone.error).toBeNull();
    const ids = async (client: SupabaseClient) => {
      const { data, error } = await client.rpc("suggest_links", { p_note: firstNotes[0] });
      if (error) throw error;
      return (data as { id: string }[]).map((note) => note.id);
    };
    expect(await ids(asFirst)).toContain(firstNotes[2]);
    expect(await ids(asSecond)).toEqual([]);

    // Dismissed again, it is suggested no more.
    const again = await asFirst
      .from("link_dismissals")
      .insert({ note_id: firstNotes[0], dismissed_id: firstNotes[2], workspace_id: firstWorkspaceId });
    expect(again.error).toBeNull();
    expect(await ids(asFirst)).not.toContain(firstNotes[2]);
    const { note_a, note_b } = pair(firstNotes[1], firstNotes[2]);
    await admin.from("note_links").delete().eq("note_a", note_a).eq("note_b", note_b);

    const after = await admin.from("link_dismissals").select("note_id, dismissed_id").eq("workspace_id", firstWorkspaceId);
    expect(after.data).toEqual([{ note_id: firstNotes[0], dismissed_id: firstNotes[2] }]);
  });

  test("R22 a second account cannot read, add, change or remove what was picked for the first account's notes, nor spend or reset its asks", async () => {
    const admin = adminClient();
    const state = async () => {
      const [asks, picks, days] = await Promise.all([
        admin.from("link_asks").select("note_id, words_hash").eq("workspace_id", firstWorkspaceId),
        admin.from("link_picks").select("note_id, picked_id").eq("workspace_id", firstWorkspaceId),
        admin.from("link_ask_days").select("asks").eq("workspace_id", firstWorkspaceId),
      ]);
      return { asks: asks.data, picks: picks.data, days: days.data };
    };
    const before = await state();
    expect(before).toEqual({
      asks: [{ note_id: noteId, words_hash: "first" }],
      picks: [{ note_id: noteId, picked_id: firstNotes[1] }],
      days: [{ asks: 1 }],
    });

    for (const table of ["link_asks", "link_picks", "link_ask_days"]) {
      expect((await asSecond.from(table).select("*")).data, table).toEqual([]);
      expect((await asSecond.from(table).delete().eq("workspace_id", firstWorkspaceId).select()).data ?? [], table).toEqual([]);
    }
    const change = await asSecond.from("link_asks").update({ words_hash: "second" }).eq("workspace_id", firstWorkspaceId).select();
    expect(change.data ?? []).toEqual([]);
    for (const workspace_id of [firstWorkspaceId, secondWorkspaceId]) {
      const asked = await asSecond.from("link_asks").insert({ note_id: firstNotes[0], workspace_id, words_hash: "x", seen_at: seenAt });
      expect(asked.error).not.toBeNull();
      for (const [note_id, picked_id] of [
        [secondNotes[0], firstNotes[0]],
        [firstNotes[0], secondNotes[0]],
      ]) {
        const cross = await asSecond.from("link_picks").insert({ note_id, picked_id, workspace_id, rank: 1, seen_at: seenAt });
        expect(cross.error).not.toBeNull();
      }
    }
    // By the functions, which reach only the caller's own notes.
    expect((await asSecond.rpc("kept_link_picks", { p_note: noteId })).data).toEqual([]);
    expect((await asSecond.rpc("link_candidates", { p_note: noteId })).data).toEqual([]);
    expect((await asSecond.rpc("take_link_ask", { p_note: noteId })).data).toBeNull();
    await asSecond.rpc("give_back_link_ask", { p_ticket: askTicket });
    await asSecond.rpc("save_link_picks", { p_note: noteId, p_hash: "second", p_seen_at: seenAt, p_picks: [firstNotes[2]] });
    await asSecond.rpc("save_link_picks", { p_note: secondNotes[0], p_hash: "own", p_seen_at: seenAt, p_picks: [firstNotes[2]] });
    expect((await admin.from("link_picks").select("note_id").eq("note_id", secondNotes[0])).data).toEqual([]);
    expect(await state()).toEqual(before);

    // No one sets the count by hand, their own included, and the 400th ask of a day is the last.
    for (const client of [asFirst, asSecond]) {
      expect((await client.from("link_ask_days").update({ asks: 0 }).eq("workspace_id", firstWorkspaceId)).error).not.toBeNull();
    }
    await admin.from("link_ask_days").update({ asks: 399 }).eq("workspace_id", firstWorkspaceId).throwOnError();
    const fourHundredth = await asFirst.rpc("take_link_ask", { p_note: noteId });
    expect(fourHundredth.data).toEqual(expect.any(String));
    expect((await asFirst.rpc("take_link_ask", { p_note: noteId })).data).toBeNull();

    // One that was refused is given back once, however often that is asked, and only by a ticket no one can look up.
    await Promise.all([1, 2, 3].map(() => asFirst.rpc("give_back_link_ask", { p_ticket: fourHundredth.data }).throwOnError()));
    await asFirst.rpc("give_back_link_ask", { p_ticket: randomUUID() }).throwOnError();
    expect((await state()).days).toEqual([{ asks: 399 }]);
    expect((await asFirst.schema("link_suggestions").from("asks_taken").select("ticket")).error).not.toBeNull();

    // A pick shows on both notes.
    for (const [one, other] of [
      [noteId, firstNotes[1]],
      [firstNotes[1], noteId],
    ]) {
      const { data } = await asFirst.rpc("kept_link_picks", { p_note: one });
      expect((data as { id: string }[]).map((note) => note.id)).toEqual([other]);
    }
  });

  test("R23 a second account cannot read, mark, move or put back the first account's notes left unlinked, and a delete and its undo keep one", async () => {
    const admin = adminClient();
    const marked = async () =>
      (await admin.from("notes_left_unlinked").select("note_id, created_at").eq("workspace_id", firstWorkspaceId).throwOnError()).data;
    const before = await marked();
    expect(before).toEqual([{ note_id: firstNotes[2], created_at: expect.any(String) }]);

    expect((await asSecond.from("notes_left_unlinked").select("note_id")).data).toEqual([]);
    expect((await asSecond.from("notes_left_unlinked").delete().eq("workspace_id", firstWorkspaceId).select()).data ?? []).toEqual([]);
    const change = await asSecond.from("notes_left_unlinked").update({ note_id: firstNotes[0] }).eq("note_id", firstNotes[2]).select();
    expect(change.data ?? []).toEqual([]);
    for (const workspace_id of [firstWorkspaceId, secondWorkspaceId]) {
      expect((await asSecond.from("notes_left_unlinked").insert({ note_id: firstNotes[1], workspace_id })).error).not.toBeNull();
    }
    expect((await asSecond.from("notes_left_unlinked").insert({ note_id: secondNotes[0], workspace_id: firstWorkspaceId })).error).not.toBeNull();
    expect((await anonClient().from("notes_left_unlinked").select("note_id")).data ?? []).toEqual([]);
    expect(await marked()).toEqual(before);

    const [lone] = await seedNotes(first.id, [{ title: "Left alone", kind: "idea" }]);
    await asFirst.from("notes_left_unlinked").insert({ note_id: lone, workspace_id: firstWorkspaceId }).throwOnError();
    const deleted = await asFirst.rpc("delete_note", { note: lone }).throwOnError();
    expect(await marked()).toEqual(before);
    await asFirst.rpc("restore_note", { snapshot: deleted.data }).throwOnError();
    expect((await marked())!.map((row) => row.note_id).sort()).toEqual([firstNotes[2], lone].sort());
    await admin.from("notes").delete().eq("id", lone);
  });

  test("R24 a second account cannot read, add to, move or take off the tags and links of the first account's essay, and they come through a delete and its undo of the note or the tag, and a merge and its undo", async () => {
    const admin = adminClient();
    const [near] = await seedNotes(first.id, [{ title: "Beside the essay", kind: "idea" }]);
    const essay = await asFirst.from("pieces").insert({ workspace_id: firstWorkspaceId, claim: "Tied essay" }).select("id").single();
    if (essay.error) throw essay.error;
    const piece_id = essay.data.id;
    const made = await asFirst.from("tags").insert({ workspace_id: firstWorkspaceId, name: "essay-only" }).select("id").single();
    if (made.error) throw made.error;
    const tag_id = made.data.id;
    await asFirst.from("piece_tags").insert({ piece_id, tag_id, workspace_id: firstWorkspaceId }).throwOnError();
    await asFirst.from("piece_links").insert({ piece_id, note_id: near, workspace_id: firstWorkspaceId }).throwOnError();
    const ties = async () => ({
      tags: (await admin.from("piece_tags").select("*").eq("piece_id", piece_id).throwOnError()).data,
      links: (await admin.from("piece_links").select("*").eq("piece_id", piece_id).throwOnError()).data,
    });
    const before = await ties();
    expect(before.tags).toEqual([expect.objectContaining({ tag_id, workspace_id: firstWorkspaceId })]);
    expect(before.links).toEqual([expect.objectContaining({ note_id: near, workspace_id: firstWorkspaceId })]);

    // Read.
    expect((await asSecond.from("piece_tags").select("tag_id")).data).toEqual([]);
    expect((await asSecond.from("piece_links").select("note_id")).data).toEqual([]);
    expect((await anonClient().from("piece_tags").select("tag_id")).data ?? []).toEqual([]);
    expect((await anonClient().from("piece_links").select("note_id")).data ?? []).toEqual([]);

    // Take off, or move to another. No one changes a row: it is made or removed.
    expect((await asSecond.from("piece_tags").delete().eq("piece_id", piece_id).select()).data ?? []).toEqual([]);
    expect((await asSecond.from("piece_links").delete().eq("piece_id", piece_id).select()).data ?? []).toEqual([]);
    for (const client of [asFirst, asSecond]) {
      expect((await client.from("piece_tags").update({ tag_id: tagId }).eq("piece_id", piece_id)).error).not.toBeNull();
      expect((await client.from("piece_links").update({ note_id: firstNotes[0] }).eq("piece_id", piece_id)).error).not.toBeNull();
    }

    // Add to it, from either workspace, or tie their own essay to what is not theirs.
    const own = await asSecond.from("pieces").insert({ workspace_id: secondWorkspaceId, claim: "Theirs" }).select("id").single();
    if (own.error) throw own.error;
    for (const workspace_id of [firstWorkspaceId, secondWorkspaceId]) {
      expect((await asSecond.from("piece_tags").insert({ piece_id, tag_id: tagId, workspace_id })).error).not.toBeNull();
      expect((await asSecond.from("piece_links").insert({ piece_id, note_id: firstNotes[0], workspace_id })).error).not.toBeNull();
      expect((await asSecond.from("piece_links").insert({ piece_id, note_id: secondNotes[0], workspace_id })).error).not.toBeNull();
      expect((await asSecond.from("piece_tags").insert({ piece_id: own.data.id, tag_id, workspace_id })).error).not.toBeNull();
      expect((await asSecond.from("piece_links").insert({ piece_id: own.data.id, note_id: near, workspace_id })).error).not.toBeNull();
    }
    expect(await ties()).toEqual(before);

    // The note deleted and put back is still linked to it.
    const note = await asFirst.rpc("delete_note", { note: near }).throwOnError();
    expect((await ties()).links).toEqual([]);
    await asFirst.rpc("restore_note", { snapshot: note.data }).throwOnError();
    expect(await ties()).toEqual(before);

    // The tag counts it, and brings it back.
    const counted = await asFirst.rpc("tags_with_counts").throwOnError();
    expect((counted.data as { id: string; items: number }[]).find((tag) => tag.id === tag_id)).toMatchObject({ items: 1 });
    const gone = await asFirst.rpc("delete_tag", { p_tag: tag_id }).throwOnError();
    expect((await ties()).tags).toEqual([]);
    await asFirst.rpc("restore_tag", { snapshot: gone.data }).throwOnError();
    expect(await ties()).toEqual(before);

    // Merged into another, it carries that one; undone, its own again.
    const other = await asFirst.from("tags").insert({ workspace_id: firstWorkspaceId, name: "essay-other" }).select("id").single();
    if (other.error) throw other.error;
    const merged = await asFirst.rpc("merge_tags", { p_source: tag_id, p_target: other.data.id }).throwOnError();
    expect(merged.data).toMatchObject({ moved: 1, already: 0, items: 1 });
    expect((await ties()).tags).toEqual([expect.objectContaining({ tag_id: other.data.id })]);
    await asFirst.rpc("undo_merge", { p_undo: (merged.data as { undo: string }).undo }).throwOnError();
    expect(await ties()).toEqual(before);

    await admin.from("pieces").delete().in("id", [piece_id, own.data.id]);
    await admin.from("notes").delete().eq("id", near);
    await admin.from("tags").delete().in("id", [tag_id, other.data.id]);
  });

  test("R6 another account cannot see, open, add to, change or delete the capture, its image or its preview", async () => {
    // See.
    expect((await asSecond.from("notes").select("id").eq("id", captureId)).data).toEqual([]);
    expect((await asSecond.from("note_images").select("id")).data).toEqual([]);
    expect((await asSecond.from("link_previews").select("url")).data).toEqual([]);

    // Open, list or sign the file.
    const bucket = asSecond.storage.from(imageBucket);
    expect((await bucket.download(imagePath)).error).not.toBeNull();
    expect((await bucket.createSignedUrl(imagePath, 60)).error).not.toBeNull();
    expect((await bucket.list(`${firstWorkspaceId}/${captureId}`)).data ?? []).toEqual([]);

    // Add files or images, in the first account's folder or under its note from its own.
    const upload = await bucket.upload(`${firstWorkspaceId}/${captureId}/planted.png`, onePixelPng(), { contentType: "image/png" });
    expect(upload.error).not.toBeNull();
    const sideways = await bucket.upload(`${secondWorkspaceId}/${captureId}/planted.png`, onePixelPng(), { contentType: "image/png" });
    expect(sideways.error).not.toBeNull();
    for (const workspace_id of [firstWorkspaceId, secondWorkspaceId]) {
      const row = await asSecond.from("note_images").insert({
        workspace_id,
        note_id: captureId,
        storage_path: `${workspace_id}/${captureId}/planted.png`,
        content_type: "image/png",
        byte_size: 1,
        width: 1,
        height: 1,
      });
      expect(row.error).not.toBeNull();
    }
    const plantedPreview = await asSecond
      .from("link_previews")
      .insert({ workspace_id: firstWorkspaceId, url: "https://example.com/planted", title: "Planted" });
    expect(plantedPreview.error).not.toBeNull();

    // Change or delete.
    const note = await asSecond.from("notes").update({ body: "Changed" }).eq("id", captureId).select("id");
    expect(note.data).toEqual([]);
    const preview = await asSecond.from("link_previews").update({ title: "Changed" }).eq("url", url).select("url");
    expect(preview.data).toEqual([]);
    const image = await asSecond.from("note_images").delete().eq("storage_path", imagePath).select("id");
    expect(image.data).toEqual([]);
    await bucket.remove([imagePath]);

    const admin = adminClient();
    const kept = await admin.from("notes").select("body").eq("id", captureId).single();
    expect(kept.data?.body).toBe(`A private thought ${url}`);
    const keptPreview = await admin.from("link_previews").select("title").eq("url", url).single();
    expect(keptPreview.data?.title).toBe("Private reading");
    expect(await imageFilesUnder([firstWorkspaceId])).toEqual([imagePath]);
  });

  test("R7 a second account cannot read, start, change, remove, gather into or take notes out of the first account's pieces", async () => {
    for (const table of ["pieces", "piece_ideas", "piece_notes"]) {
      const read = await asSecond.from(table).select("*").eq("workspace_id", firstWorkspaceId);
      expect(read.data, table).toEqual([]);
    }

    const start = await asSecond.from("pieces").insert({ workspace_id: firstWorkspaceId, claim: "Planted" });
    expect(start.error).not.toBeNull();
    const claim = await asSecond.from("pieces").update({ claim: "Changed" }).eq("id", pieceId).select();
    expect(claim.data ?? []).toEqual([]);
    // Marking it done, or taking the mark off once the first account has set it.
    const brainDump = await asSecond.from("pieces").update({ brain_dump: "Changed" }).eq("id", pieceId).select();
    expect(brainDump.data ?? []).toEqual([]);
    const markDone = await asSecond.from("pieces").update({ done_at: new Date().toISOString() }).eq("id", pieceId).select();
    expect(markDone.data ?? []).toEqual([]);
    const doneAt = "2026-12-20T09:00:00+00:00";
    await adminClient().from("pieces").update({ done_at: doneAt }).eq("id", pieceId).throwOnError();
    const undo = await asSecond.from("pieces").update({ done_at: null }).eq("id", pieceId).select();
    expect(undo.data ?? []).toEqual([]);
    const marked = await adminClient().from("pieces").select("done_at").eq("id", pieceId).single();
    expect(marked.data && new Date(marked.data.done_at!).toISOString()).toBe(new Date(doneAt).toISOString());
    await adminClient().from("pieces").update({ done_at: null }).eq("id", pieceId).throwOnError();

    const addIdea = await asSecond
      .from("piece_ideas")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, body: "Planted", position: 1 });
    expect(addIdea.error).not.toBeNull();
    const editIdea = await asSecond.from("piece_ideas").update({ body: "Changed" }).eq("id", ideaId).select();
    expect(editIdea.data ?? []).toEqual([]);
    const removeIdea = await asSecond.from("piece_ideas").delete().eq("id", ideaId).select();
    expect(removeIdea.data ?? []).toEqual([]);

    const gather = await asSecond.from("piece_notes").insert({ piece_id: pieceId, note_id: firstNotes[1], workspace_id: firstWorkspaceId });
    expect(gather.error).not.toBeNull();
    const ignored = await asSecond
      .from("piece_notes")
      .upsert(
        { piece_id: pieceId, note_id: firstNotes[1], workspace_id: firstWorkspaceId },
        { onConflict: "piece_id,note_id", ignoreDuplicates: true },
      );
    expect(ignored.error).not.toBeNull();
    const takenOut = await asSecond.from("piece_notes").delete().eq("piece_id", pieceId).select();
    expect(takenOut.data ?? []).toEqual([]);

    const admin = adminClient();
    const piece = await admin.from("pieces").select("claim, brain_dump").eq("id", pieceId).single();
    expect(piece.data).toEqual({ claim: "Private claim", brain_dump: "Private brain dump" });
    const ideas = await admin.from("piece_ideas").select("body").eq("piece_id", pieceId);
    expect(ideas.data).toEqual([{ body: "Private idea" }]);
    const notes = await admin.from("piece_notes").select("note_id").eq("piece_id", pieceId);
    expect(notes.data).toEqual([{ note_id: firstNotes[0] }]);
  });

  test("R8 a second account cannot read, place, move or remove the first account's cards and arrows", async () => {
    const admin = adminClient();
    const spot = await admin.from("board_cards").select("x, y").eq("id", firstCards[0]).single();

    for (const table of ["board_cards", "board_arrows"]) {
      const read = await asSecond.from(table).select("*").eq("piece_id", pieceId);
      expect(read.data ?? [], table).toEqual([]);
    }
    const moved = await asSecond.from("board_cards").update({ x: 999 }).eq("id", firstCards[0]).select();
    expect(moved.data ?? []).toEqual([]);
    const removedCards = await asSecond.from("board_cards").delete().eq("piece_id", pieceId).select();
    expect(removedCards.data ?? []).toEqual([]);
    const removedArrows = await asSecond.from("board_arrows").delete().eq("piece_id", pieceId).select();
    expect(removedArrows.data ?? []).toEqual([]);

    // Not on the first account's board, and not on a board in the second account's own workspace.
    const intoFirst = await asSecond
      .from("board_arrows")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, from_card: firstCards[1], to_card: firstCards[0] });
    expect(intoFirst.error).not.toBeNull();
    const ownPiece = await asSecond.from("pieces").insert({ workspace_id: secondWorkspaceId, claim: "Mine" }).select("id").single();
    if (ownPiece.error) throw ownPiece.error;
    const stolen = await asSecond
      .from("board_cards")
      .insert({ piece_id: ownPiece.data.id, workspace_id: secondWorkspaceId, idea_id: ideaId, x: 0, y: 0 });
    expect(stolen.error).not.toBeNull();
    const intoTheirs = await asSecond
      .from("board_cards")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, idea_id: ideaId, x: 0, y: 0 });
    expect(intoTheirs.error).not.toBeNull();

    const cards = await admin.from("board_cards").select("x, y").eq("id", firstCards[0]).single();
    expect(cards.data).toEqual(spot.data);
    const arrows = await admin.from("board_arrows").select("id").eq("piece_id", pieceId);
    expect(arrows.data).toHaveLength(1);
  });

  test("R18 a second account cannot read, add to, move or clear the first account's map", async () => {
    const admin = adminClient();
    const placesOf = async () => {
      const { data } = await admin.from("map_places").select("note_id, piece_id, x, y").eq("workspace_id", firstWorkspaceId).order("x");
      return data;
    };
    const before = await placesOf();
    expect(before).toEqual([
      { note_id: noteId, piece_id: null, x: 10, y: 20 },
      { note_id: null, piece_id: pieceId, x: 30, y: 40 },
    ]);

    const read = await asSecond.from("map_places").select("*").eq("workspace_id", firstWorkspaceId);
    expect(read.data ?? []).toEqual([]);
    const moved = await asSecond.from("map_places").update({ x: 999 }).eq("workspace_id", firstWorkspaceId).select();
    expect(moved.data ?? []).toEqual([]);
    const cleared = await asSecond.from("map_places").delete().eq("workspace_id", firstWorkspaceId).select();
    expect(cleared.data ?? []).toEqual([]);

    // Not on the first account's map, nor one of the first account's notes on their own.
    const spot = { x: 1, y: 1 };
    const inserts: Record<string, string | number>[] = [
      { ...spot, workspace_id: firstWorkspaceId, note_id: firstNotes[1] },
      { ...spot, workspace_id: secondWorkspaceId, note_id: firstNotes[1] },
      { ...spot, workspace_id: secondWorkspaceId, piece_id: pieceId },
    ];
    for (const row of inserts) expect((await asSecond.from("map_places").insert(row)).error).not.toBeNull();
    // Three new against two placed would lay the map out again, for its own writer.
    const over = await asSecond.rpc("save_map_places", {
      p_workspace_id: firstWorkspaceId,
      p_places: firstNotes.map((note_id) => ({ note_id, x: 1, y: 1 })),
    });
    expect(over.error).not.toBeNull();

    expect(await placesOf()).toEqual(before);
  });

  test("R19 a second account cannot rename, merge, delete or restore the first account's tags, rename its tag files or undo its merge", async () => {
    const admin = adminClient();
    const tagsOf = async () => {
      const tags = await admin.from("tags").select("id, name, note_tags(note_id)").eq("workspace_id", firstWorkspaceId).order("name");
      const files = await admin.from("vault_texts").select("source_path, title, tag_id").eq("workspace_id", firstWorkspaceId).order("source_path");
      return { tags: tags.data, files: files.data };
    };
    const before = await tagsOf();
    expect(before.tags!.map((tag) => tag.name)).toEqual(["calm", "private", "shared"]);
    const other = before.tags!.find((tag) => tag.id !== tagId)!.id;
    const own = await asSecond.from("tags").insert({ workspace_id: secondWorkspaceId, name: "theirs" }).select("id").single();
    expect(own.error).toBeNull();

    expect((await asSecond.rpc("tags_with_counts")).data!.map((tag: { id: string }) => tag.id)).not.toContain(tagId);
    expect((await asSecond.rpc("tags_in_common", { p_source: tagId, p_target: other })).data).toBe(0);
    expect((await asSecond.rpc("rename_tag", { p_tag: tagId, p_name: "taken" })).error).not.toBeNull();
    // Into each other, into the second account's own tag, and the second's own into the first's.
    for (const [p_source, p_target] of [[tagId, other], [tagId, own.data!.id], [own.data!.id, tagId]]) {
      expect((await asSecond.rpc("merge_tags", { p_source, p_target })).error, `${p_source} into ${p_target}`).not.toBeNull();
    }
    expect((await asSecond.rpc("delete_tag", { p_tag: tagId })).error).not.toBeNull();
    const planted = await asSecond.rpc("restore_tag", {
      snapshot: {
        tag: { id: randomUUID(), workspace_id: firstWorkspaceId, name: "planted", created_at: new Date().toISOString() },
        notes: [{ note_id: noteId, created_at: new Date().toISOString() }],
        files: [],
        kept: [],
      },
    });
    expect(planted.error).not.toBeNull();

    // The tables themselves, which the functions change as the caller.
    expect((await asSecond.from("tags").update({ name: "taken" }).eq("id", tagId).select()).data ?? []).toEqual([]);
    expect((await asSecond.from("tags").delete().eq("id", tagId).select()).data ?? []).toEqual([]);
    const refile = await asSecond.from("vault_texts").update({ source_path: "Tags/taken.md" }).eq("workspace_id", firstWorkspaceId).select();
    expect(refile.data ?? []).toEqual([]);

    // A merge of the first account's own, which only the first account can take back.
    const spare = await asFirst.from("tags").insert({ workspace_id: firstWorkspaceId, name: "spare" }).select("id").single();
    expect(spare.error).toBeNull();
    const merged = await asFirst.rpc("merge_tags", { p_source: tagId, p_target: spare.data!.id });
    expect(merged.error).toBeNull();
    const { undo } = merged.data as { undo: string };
    expect((await asSecond.rpc("undo_merge", { p_undo: undo })).error).not.toBeNull();
    expect((await asFirst.rpc("undo_merge", { p_undo: undo })).error).toBeNull();
    // Once only: the undo is gone with its use.
    expect((await asFirst.rpc("undo_merge", { p_undo: undo })).error).not.toBeNull();
    expect((await asFirst.from("tags").delete().eq("id", spare.data!.id)).error).toBeNull();

    expect(await tagsOf()).toEqual(before);
    const { error } = await admin.from("tags").delete().eq("id", own.data!.id);
    if (error) throw error;
  });

  test("R9 a second account cannot read, save into or change the first account's paragraphs", async () => {
    const { tries, kept, typed, sentences, save } = written;
    for (const table of ["piece_paragraphs", "paragraph_sentences", "sentence_tries"]) {
      const read = await asSecond.from(table).select("*").eq("workspace_id", firstWorkspaceId);
      expect(read.data, table).toEqual([]);
    }
    const overwrite = await asSecond.rpc("save_paragraph", save(sentences(tries[0], { ...typed, [tries[1]]: "Planted." }), 1));
    expect(overwrite.error).not.toBeNull();
    const planted = await asSecond.rpc("save_paragraph", save([], 0, randomUUID()));
    expect(planted.error).not.toBeNull();
    const emptied = await asSecond.rpc("save_paragraph", save([], 1));
    expect(emptied.error).not.toBeNull();

    const edited = await asSecond.from("sentence_tries").update({ body: "Planted." }).eq("id", tries[1]).select();
    expect(edited.data ?? []).toEqual([]);
    const moved = await asSecond.from("paragraph_sentences").update({ chosen_try: tries[1] }).eq("id", kept).select();
    expect(moved.data ?? []).toEqual([]);
    const removed = await asSecond.from("paragraph_sentences").delete().eq("id", kept).select();
    expect(removed.data ?? []).toEqual([]);
    const added = await asSecond.from("sentence_tries").insert({
      id: randomUUID(),
      sentence_id: kept,
      workspace_id: secondWorkspaceId,
      position: 9,
      body: "Planted.",
    });
    expect(added.error).not.toBeNull();

    // Not under the first account's idea, even from the second account's own piece.
    const own = await asSecond.from("pieces").insert({ workspace_id: secondWorkspaceId }).select("id").single();
    if (own.error) throw own.error;
    const borrowed = await asSecond.rpc("save_paragraph", save([], 0, randomUUID(), own.data.id));
    expect(borrowed.error).not.toBeNull();

    const admin = adminClient();
    const bodies = await admin.from("sentence_tries").select("body").eq("sentence_id", kept).order("position");
    expect(bodies.data).toEqual([{ body: "First try, typed." }, { body: "Second try, typed." }]);
    const state = await admin.from("paragraph_sentences").select("chosen_try").eq("id", kept).single();
    expect(state.data!.chosen_try).toBe(tries[0]);
    const count = await admin.from("paragraph_sentences").select("*", { count: "exact", head: true }).eq("paragraph_id", written.id);
    expect(count.count).toBe(2);
  });

  test("R10 a second account cannot import into, link in, or read the paths of the first account's workspace", async () => {
    const intoFirst = await asSecond.rpc("import_vault_notes", {
      p_workspace_id: firstWorkspaceId,
      p_notes: [{ ...vault[0], path: "c.md", title: "Planted" }],
    });
    expect(intoFirst.error).not.toBeNull();
    const linkFirst = await asSecond.rpc("import_vault_links", { p_workspace_id: firstWorkspaceId, p_links: [["a.md", "b.md"]] });
    expect(linkFirst.data ?? 0).toBe(0);
    const read = await asSecond.from("notes").select("source_path, frontmatter").eq("workspace_id", firstWorkspaceId);
    expect(read.data).toEqual([]);

    const admin = adminClient();
    const imported = await admin
      .from("notes")
      .select("title")
      .eq("workspace_id", firstWorkspaceId)
      .not("source_path", "is", null)
      .order("title");
    expect(imported.data).toEqual([{ title: "Imported A" }, { title: "Imported B" }]);
    const links = await admin.from("note_links").select("note_a, note_b").eq("workspace_id", firstWorkspaceId);
    expect(links.data).toEqual([pair(firstNotes[0], firstNotes[1])]);
  });

  test("R11 the piece functions reach only the caller's own notes and ideas, and start a piece from two of them", async () => {
    const admin = adminClient();
    const piecesIn = async () =>
      (await admin.from("pieces").select("*", { count: "exact", head: true }).eq("workspace_id", firstWorkspaceId)).count;
    const before = await piecesIn();

    const start = await asSecond.rpc("start_piece_from_notes", { note_ids: firstNotes.slice(0, 2) });
    expect(start.error).not.toBeNull();
    const mixed = await asSecond.rpc("start_piece_from_notes", { note_ids: [secondNotes[0], firstNotes[0]] });
    expect(mixed.error).not.toBeNull();
    const reorder = await asSecond.rpc("reorder_piece_ideas", { piece: pieceId, idea_ids: [ideaId] });
    expect(reorder.error).not.toBeNull();
    const signedOut = await anonClient().rpc("start_piece_from_notes", { note_ids: firstNotes.slice(0, 2) });
    expect(signedOut.error).not.toBeNull();
    expect(await piecesIn()).toBe(before);

    // The writer's own two notes start a piece in their workspace, with both gathered.
    const own = await asFirst.rpc("start_piece_from_notes", { note_ids: firstNotes.slice(0, 2) });
    expect(own.error).toBeNull();
    const piece = await admin.from("pieces").select("workspace_id, created_by, piece_notes(note_id)").eq("id", own.data).single();
    expect(piece.data).toEqual({
      workspace_id: firstWorkspaceId,
      created_by: first.id,
      piece_notes: expect.arrayContaining(firstNotes.slice(0, 2).map((note_id) => ({ note_id }))),
    });
    expect(piece.data!.piece_notes).toHaveLength(2);
    await admin.from("pieces").delete().eq("id", own.data);
  });

  test("R12 rows stay in their own workspace and piece, and cannot be re-owned or moved", async () => {
    const admin = adminClient();

    // Who made a note, who started a piece and where it lives do not change.
    const owner = await asFirst.from("notes").update({ created_by: second.id }).eq("id", noteId);
    expect(owner.error?.code).toBe("42501");
    expect((await admin.from("notes").select("created_by").eq("id", noteId).single()).data?.created_by).toBe(first.id);
    const moved = await asFirst.from("pieces").update({ workspace_id: secondWorkspaceId }).eq("id", pieceId);
    expect(moved.error).not.toBeNull();
    const starter = await asFirst.from("pieces").update({ created_by: second.id }).eq("id", pieceId);
    expect(starter.error).not.toBeNull();
    const ideaMoved = await asFirst
      .from("piece_ideas")
      .update({ piece_id: pieceId, workspace_id: secondWorkspaceId })
      .eq("id", ideaId);
    expect(ideaMoved.error).not.toBeNull();

    // The second account's own piece cannot gather the first account's note.
    const own = await asSecond.from("pieces").insert({ workspace_id: secondWorkspaceId }).select("id").single();
    expect(own.error).toBeNull();
    for (const workspace_id of [firstWorkspaceId, secondWorkspaceId]) {
      const cross = await asSecond.from("piece_notes").insert({ piece_id: own.data!.id, note_id: firstNotes[0], workspace_id });
      expect(cross.error).not.toBeNull();
    }

    // Even with the secret key, a link, a gathered note or an idea cannot reach into another workspace.
    const link = await admin.from("note_links").insert({ ...pair(firstNotes[2], secondNotes[0]), workspace_id: firstWorkspaceId });
    expect(link.error?.code).toBe("23503");
    const note = await admin.from("piece_notes").insert({ piece_id: pieceId, note_id: secondNotes[0], workspace_id: firstWorkspaceId });
    expect(note.error?.code).toBe("23503");
    const idea = await admin
      .from("piece_ideas")
      .insert({ piece_id: pieceId, workspace_id: secondWorkspaceId, body: "Elsewhere", position: 1 });
    expect(idea.error?.code).toBe("23503");

    // A card and an arrow stay on their own piece's board.
    const other = await asFirst.from("pieces").insert({ workspace_id: firstWorkspaceId, claim: "Another piece" }).select("id").single();
    if (other.error) throw other.error;
    const borrowed = await asFirst
      .from("board_cards")
      .insert({ piece_id: other.data.id, workspace_id: firstWorkspaceId, idea_id: ideaId, x: 0, y: 0 });
    expect(borrowed.error).not.toBeNull();
    const otherIdea = await asFirst
      .from("piece_ideas")
      .insert({ piece_id: other.data.id, workspace_id: firstWorkspaceId, body: "Elsewhere", position: 0 })
      .select("id")
      .single();
    const card = await asFirst
      .from("board_cards")
      .insert({ piece_id: other.data.id, workspace_id: firstWorkspaceId, idea_id: otherIdea.data!.id, x: 0, y: 0 })
      .select("id")
      .single();
    expect(card.error).toBeNull();
    for (const piece of [pieceId, other.data.id]) {
      const across = await asFirst
        .from("board_arrows")
        .insert({ piece_id: piece, workspace_id: firstWorkspaceId, from_card: firstCards[0], to_card: card.data!.id });
      expect(across.error, piece).not.toBeNull();
    }
    await admin.from("pieces").delete().eq("id", other.data.id);
  });

  test("R13 a member saves a paragraph's sentences and tries, and only the try in the piece changes", async () => {
    const admin = adminClient();
    const piece = await asFirst.from("pieces").insert({ workspace_id: firstWorkspaceId, claim: "Writing" }).select("id").single();
    if (piece.error) throw piece.error;
    const idea = await asFirst
      .from("piece_ideas")
      .insert({ piece_id: piece.data.id, workspace_id: firstWorkspaceId, body: "Written under", position: 0 })
      .select("id")
      .single();
    if (idea.error) throw idea.error;
    const { id, kept, out, tries, typed, sentences, save } = draft(() => ({ piece: piece.data.id, idea: idea.data.id }));
    const before = await admin.from("pieces").select("updated_at").eq("id", piece.data.id).single();

    expect((await asFirst.rpc("save_paragraph", save(sentences(), 0))).data).toBe(1);
    expect((await asFirst.rpc("save_paragraph", save(sentences(), 1))).data).toBe(2);
    // A page showing an older revision is refused, and so is making the paragraph again.
    expect((await asFirst.rpc("save_paragraph", save([], 1))).error?.code).toBe("40001");
    expect((await asFirst.rpc("save_paragraph", save([], 0))).error?.code).toBe("40001");
    const after = await admin.from("pieces").select("updated_at").eq("id", piece.data.id).single();
    expect(after.data!.updated_at > before.data!.updated_at).toBe(true);

    const rows = await asFirst.from("paragraph_sentences").select("id, position, chosen_try").eq("paragraph_id", id).order("position");
    expect(rows.data).toEqual([
      { id: kept, position: 0, chosen_try: tries[0] },
      { id: out, position: null, chosen_try: tries[2] },
    ]);

    // Typing in the try in the piece and then choosing another reach the database in one save.
    const chosen = await asFirst.rpc("save_paragraph", save(sentences(tries[1], { [tries[0]]: typed[tries[0]] }), 2));
    expect(chosen.error).toBeNull();
    // Typing in the newly chosen try; the first try stays as written.
    expect((await asFirst.rpc("save_paragraph", save(sentences(tries[1], typed), 3))).data).toBe(4);
    const bodies = await admin.from("sentence_tries").select("body").eq("sentence_id", kept).order("position");
    expect(bodies.data).toEqual([{ body: "First try, typed." }, { body: "Second try, typed." }]);

    // A try not in the piece is never rewritten, by the function or directly.
    const rewrite = await asFirst.rpc("save_paragraph", save(sentences(tries[1], { ...typed, [tries[0]]: "Rewritten." }), 4));
    expect(rewrite.error).not.toBeNull();
    const direct = await asFirst.from("sentence_tries").update({ body: "Rewritten." }).eq("id", tries[0]).select();
    expect(direct.data ?? []).toEqual([]);
    // A try is never deleted on its own, and a sentence chooses only its own tries.
    const deleted = await asFirst.from("sentence_tries").delete().eq("id", tries[0]).select();
    expect(deleted.error).not.toBeNull();
    const borrowed = await asFirst.rpc("save_paragraph", save(sentences(tries[2], typed), 4));
    expect(borrowed.error).not.toBeNull();
    const stolenTry = sentences(tries[1], typed);
    stolenTry[0].tries.push({ id: tries[2], body: "Taken out." });
    expect((await asFirst.rpc("save_paragraph", save(stolenTry, 4))).error).not.toBeNull();

    const still = await admin.from("sentence_tries").select("body").eq("sentence_id", kept).order("position");
    expect(still.data).toEqual([{ body: "First try, typed." }, { body: "Second try, typed." }]);
    const revision = await admin.from("piece_paragraphs").select("revision").eq("id", id).single();
    expect(revision.data!.revision).toBe(4);
    const state = await admin.from("paragraph_sentences").select("chosen_try").eq("id", kept).single();
    expect(state.data!.chosen_try).toBe(tries[1]);
    await admin.from("pieces").delete().eq("id", piece.data.id);
  });

  test("R14 deletes never take the writer's words, take only what hangs off what was deleted, and a deleted note comes back whole", async () => {
    const admin = adminClient();
    const [lone, stays, onBoard] = await seedNotes(first.id, [
      { title: "Goes away", kind: "idea" },
      { title: "Stays", kind: "idea" },
      { title: "On the board", kind: "idea" },
    ]);

    // Deleting a note removes its links.
    const link = await admin.from("note_links").insert({ ...pair(lone, stays), workspace_id: firstWorkspaceId });
    expect(link.error).toBeNull();

    // A piece with the note gathered, an idea, and the idea and another note on its board joined by an arrow.
    const piece = await asFirst.from("pieces").insert({ workspace_id: firstWorkspaceId, claim: "Deletes" }).select("id").single();
    if (piece.error) throw piece.error;
    const pieceRow = { piece_id: piece.data.id, workspace_id: firstWorkspaceId };
    const gathered = await asFirst.from("piece_notes").insert([
      { ...pieceRow, note_id: lone },
      { ...pieceRow, note_id: onBoard },
    ]);
    expect(gathered.error).toBeNull();
    const idea = await asFirst.from("piece_ideas").insert({ ...pieceRow, body: "Goes too", position: 0 }).select("id").single();
    if (idea.error) throw idea.error;
    const cards = await asFirst
      .from("board_cards")
      .insert([
        { ...pieceRow, idea_id: idea.data.id, x: 0, y: 0 },
        { ...pieceRow, note_id: onBoard, x: 300, y: 0 },
      ])
      .select("id");
    if (cards.error) throw cards.error;
    const arrow = await asFirst.from("board_arrows").insert({ ...pieceRow, from_card: cards.data[0].id, to_card: cards.data[1].id });
    expect(arrow.error).toBeNull();
    const { kept, out, tries, typed, sentences, save } = draft(() => ({ piece: piece.data.id, idea: idea.data.id }));
    expect((await asFirst.rpc("save_paragraph", save(sentences(tries[0], typed), 0))).data).toBe(1);

    const before = await admin.from("pieces").select("updated_at").eq("id", piece.data.id).single();
    await admin.from("notes").delete().eq("id", lone);
    const links = await admin.from("note_links").select("*", { count: "exact", head: true }).or(`note_a.eq.${lone},note_b.eq.${lone}`);
    expect(links.count).toBe(0);
    const out1 = await admin.from("piece_notes").select("*", { count: "exact", head: true }).eq("note_id", lone);
    expect(out1.count).toBe(0);
    // The writer did not work on the piece, so it keeps its place in the list.
    const after = await admin.from("pieces").select("updated_at").eq("id", piece.data.id).single();
    expect(after.data!.updated_at).toBe(before.data!.updated_at);

    // A card back in the tray takes its arrows; taking a note out of the piece takes its card.
    const tray = await asFirst.from("board_cards").delete().eq("id", cards.data[0].id);
    expect(tray.error).toBeNull();
    const arrows = await admin.from("board_arrows").select("*", { count: "exact", head: true }).eq("piece_id", piece.data.id);
    expect(arrows.count).toBe(0);
    const takenOut = await asFirst.from("piece_notes").delete().eq("piece_id", piece.data.id).eq("note_id", onBoard);
    expect(takenOut.error).toBeNull();
    const left = await admin.from("board_cards").select("*", { count: "exact", head: true }).eq("piece_id", piece.data.id);
    expect(left.count).toBe(0);

    // Deleting the idea keeps the words written under it.
    const removed = await asFirst.from("piece_ideas").delete().eq("id", idea.data.id);
    expect(removed.error).toBeNull();
    const row = await admin.from("piece_paragraphs").select("idea_id, note_id").eq("piece_id", piece.data.id).single();
    expect(row.data).toEqual({ idea_id: null, note_id: null });
    const bodies = await admin.from("sentence_tries").select("body").eq("sentence_id", kept).order("position");
    expect(bodies.data).toEqual([{ body: "First try, typed." }, { body: "Second try, typed." }]);
    // Saving with only the kept sentence deletes the one left out, with its tries.
    const one = await asFirst.rpc("save_paragraph", save(sentences(tries[0], typed).slice(0, 1), 1));
    expect(one.error).toBeNull();
    const gone = await admin.from("sentence_tries").select("*", { count: "exact", head: true }).eq("sentence_id", out);
    expect(gone.count).toBe(0);

    // Deleting a piece takes its paragraphs, and the notes stay.
    await admin.from("pieces").delete().eq("id", piece.data.id);
    for (const table of ["piece_ideas", "piece_notes", "piece_paragraphs"]) {
      const { count } = await admin.from(table).select("*", { count: "exact", head: true }).eq("piece_id", piece.data.id);
      expect(count, table).toBe(0);
    }
    const notes = await admin.from("notes").select("id").in("id", [stays, onBoard]);
    expect(notes.data).toHaveLength(2);

    // Deleted with an undo: the note goes in one step, and comes back with its tag, link, vault file and essay ties.
    const keptNote = await asFirst
      .from("notes")
      .insert({
        workspace_id: firstWorkspaceId,
        title: "Kept close",
        body: "Mine.",
        kind: "idea",
        in_inbox: false,
        source_path: "Notes/Kept close.md",
        frontmatter: "aliases: [close]",
      })
      .select("id")
      .single();
    if (keptNote.error) throw keptNote.error;
    const keptId = keptNote.data.id;
    const ties = await Promise.all([
      asFirst.from("note_tags").insert({ note_id: keptId, tag_id: tagId, workspace_id: firstWorkspaceId }),
      asFirst.from("note_links").insert({ ...pair(keptId, stays), workspace_id: firstWorkspaceId }),
      asFirst.from("piece_notes").insert({ piece_id: pieceId, note_id: keptId, workspace_id: firstWorkspaceId }),
    ]);
    for (const { error } of ties) expect(error).toBeNull();
    const card = await asFirst
      .from("board_cards")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, note_id: keptId, x: 600, y: 0 })
      .select("id")
      .single();
    if (card.error) throw card.error;
    const tied = await asFirst
      .from("board_arrows")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, from_card: firstCards[0], to_card: card.data.id });
    expect(tied.error).toBeNull();
    const underNote = draft(() => ({ piece: pieceId, idea: ideaId }));
    const paragraph = await asFirst.rpc("save_paragraph", {
      ...underNote.save(underNote.sentences(), 0),
      idea: null,
      note: keptId,
    });
    expect(paragraph.error).toBeNull();

    for (const { error } of await Promise.all([
      asFirst.from("map_places").insert({ note_id: keptId, workspace_id: firstWorkspaceId, x: 12.5, y: -3 }),
      asFirst.from("link_dismissals").insert({ note_id: keptId, dismissed_id: firstNotes[1], workspace_id: firstWorkspaceId }),
      asFirst.from("notes_left_unlinked").insert({ note_id: keptId, workspace_id: firstWorkspaceId }),
      asFirst.from("piece_links").insert({ piece_id: pieceId, note_id: keptId, workspace_id: firstWorkspaceId }),
    ]))
      expect(error).toBeNull();

    // What the page keeps before it asks for the delete is all that the delete hands back.
    const read = await readSnapshots(asFirst, [keptId]);
    expect(await readSnapshots(asSecond, [keptId])).toEqual([]);
    const deleted = await asFirst.rpc("delete_note", { note: keptId });
    expect(deleted.error).toBeNull();
    expect(read).toEqual([{ id: keptId, snapshot: deleted.data }]);
    expect((await admin.from("notes").select("id").eq("id", keptId)).data).toEqual([]);
    const restored = await asFirst.rpc("restore_note", { snapshot: deleted.data });
    expect(restored.error).toBeNull();
    const back = await asFirst
      .from("notes")
      .select("title, body, source_path, frontmatter, note_tags(tag_id), piece_notes(piece_id)")
      .eq("id", keptId)
      .single();
    expect(back.error).toBeNull();
    expect(back.data).toEqual({
      title: "Kept close",
      body: "Mine.",
      source_path: "Notes/Kept close.md",
      frontmatter: "aliases: [close]",
      note_tags: [{ tag_id: tagId }],
      piece_notes: [{ piece_id: pieceId }],
    });
    const backCards = await asFirst.from("board_cards").select("id").eq("note_id", keptId);
    expect(backCards.data).toEqual([{ id: card.data.id }]);
    const backLinks = await asFirst.from("note_links").select("note_a, note_b").or(`note_a.eq.${keptId},note_b.eq.${keptId}`);
    expect(backLinks.data).toEqual([pair(keptId, stays)]);
    const backArrows = await asFirst.from("board_arrows").select("from_card").eq("to_card", card.data.id);
    expect(backArrows.data).toEqual([{ from_card: firstCards[0] }]);
    const backParagraph = await asFirst.from("piece_paragraphs").select("note_id").eq("id", underNote.id).single();
    expect(backParagraph.data).toEqual({ note_id: keptId });
    // Only restore_note puts a paragraph back under its note; the writer cannot move one off it directly.
    const untied = await asFirst.from("piece_paragraphs").update({ note_id: null }).eq("id", underNote.id);
    expect(untied.error?.code).toBe("42501");
    // Restoring again leaves the note as it is.
    expect((await asFirst.rpc("restore_note", { snapshot: deleted.data })).error).toBeNull();
    await admin.from("notes").delete().eq("id", keptId);
  });

  test("R15 the database keeps links, captures, ideas, gathered notes, imported paths, restored notes and notes of 500,000 characters whole", async () => {
    const admin = adminClient();

    // A link is stored once, one way round, never to the note itself.
    const again = await asFirst.from("note_links").insert({ ...pair(firstNotes[0], firstNotes[1]), workspace_id: firstWorkspaceId });
    expect(again.error?.code).toBe("23505");
    const forwards = pair(firstNotes[0], firstNotes[1]);
    const backwards = await asFirst
      .from("note_links")
      .insert({ note_a: forwards.note_b, note_b: forwards.note_a, workspace_id: firstWorkspaceId });
    expect(backwards.error?.code).toBe("23514");
    const self = await asFirst.from("note_links").insert({ note_a: firstNotes[2], note_b: firstNotes[2], workspace_id: firstWorkspaceId });
    expect(self.error?.code).toBe("23514");

    // A capture cannot be filed without a title.
    const filed = await asFirst.from("notes").update({ in_inbox: false, kind: "idea" }).eq("id", captureId);
    expect(filed.error?.code).toBe("23514");

    // Ideas are reordered whole or not at all, and changing one moves the piece up.
    const before = await admin.from("pieces").select("updated_at").eq("id", pieceId).single();
    const added = await asFirst
      .from("piece_ideas")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, body: "Second idea", position: 1 })
      .select("id")
      .single();
    expect(added.error).toBeNull();
    const after = await admin.from("pieces").select("updated_at").eq("id", pieceId).single();
    expect(after.data!.updated_at > before.data!.updated_at).toBe(true);
    for (const idea_ids of [[ideaId], [ideaId, ideaId], [added.data!.id, ideaId, ideaId]]) {
      const partial = await asFirst.rpc("reorder_piece_ideas", { piece: pieceId, idea_ids });
      expect(partial.error).not.toBeNull();
    }
    const whole = await asFirst.rpc("reorder_piece_ideas", { piece: pieceId, idea_ids: [added.data!.id, ideaId] });
    expect(whole.error).toBeNull();
    const order = await admin.from("piece_ideas").select("body").eq("piece_id", pieceId).order("position");
    expect(order.data).toEqual([{ body: "Second idea" }, { body: "Private idea" }]);
    await admin.from("piece_ideas").delete().eq("id", added.data!.id);

    // A note is gathered once however often it is added, and gathering moves the piece up.
    const beforeGather = await admin.from("pieces").select("updated_at").eq("id", pieceId).single();
    const row = { piece_id: pieceId, note_id: firstNotes[1], workspace_id: firstWorkspaceId };
    for (let i = 0; i < 2; i++) {
      const gathered = await asFirst.from("piece_notes").upsert(row, { onConflict: "piece_id,note_id", ignoreDuplicates: true });
      expect(gathered.error).toBeNull();
    }
    const twice = await admin.from("piece_notes").select("note_id").eq("piece_id", pieceId).eq("note_id", firstNotes[1]);
    expect(twice.data).toHaveLength(1);
    const afterGather = await admin.from("pieces").select("updated_at").eq("id", pieceId).single();
    expect(afterGather.data!.updated_at > beforeGather.data!.updated_at).toBe(true);
    // Taken out again, as often as asked; the note itself stays.
    for (let i = 0; i < 2; i++) {
      const removed = await asFirst.from("piece_notes").delete().eq("piece_id", pieceId).eq("note_id", firstNotes[1]);
      expect(removed.error).toBeNull();
    }
    const notes = await admin.from("piece_notes").select("note_id").eq("piece_id", pieceId);
    expect(notes.data).toEqual([{ note_id: firstNotes[0] }]);
    expect((await admin.from("notes").select("id").eq("id", firstNotes[1])).data).toHaveLength(1);

    // A restore that cannot be done whole leaves nothing behind: here an image row points outside the note's folder.
    const lost = randomUUID();
    const broken = await asFirst.rpc("restore_note", {
      snapshot: {
        note: {
          id: lost,
          workspace_id: firstWorkspaceId,
          title: "Half back",
          body: "",
          kind: "idea",
          in_inbox: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        tags: [{ tag_id: tagId, created_at: new Date().toISOString() }],
        links: [],
        images: [
          {
            id: randomUUID(),
            storage_path: `${secondWorkspaceId}/elsewhere/file.png`,
            content_type: "image/png",
            byte_size: 10,
            width: 1,
            height: 1,
            created_at: new Date().toISOString(),
          },
        ],
        pieces: [],
        cards: [],
        arrows: [],
        paragraphs: [],
      },
    });
    expect(broken.error).toMatchObject({ code: "23514", message: expect.stringContaining("note_images") });
    expect((await admin.from("notes").select("id").eq("id", lost)).data).toEqual([]);
    expect((await admin.from("note_tags").select("tag_id").eq("note_id", lost)).data).toEqual([]);

    // A path is imported once per workspace, and a member cannot change it.
    const reimported = await asFirst.rpc("import_vault_notes", { p_workspace_id: firstWorkspaceId, p_notes: vault });
    expect(reimported.data).toEqual({ notes: 0, tags: 0 });
    const duplicate = await admin
      .from("notes")
      .insert({ workspace_id: firstWorkspaceId, created_by: first.id, title: "Copy", kind: "idea", source_path: "a.md" });
    expect(duplicate.error?.code).toBe("23505");
    const move = await asFirst.from("notes").update({ source_path: "moved.md" }).eq("source_path", "a.md");
    expect(move.error).not.toBeNull();

    // A note holds 500,000 characters of text and as many of frontmatter, two bytes each here, and not one more.
    const long = "é".repeat(500_000);
    const brought = await asFirst.rpc("import_vault_notes", {
      p_workspace_id: firstWorkspaceId,
      p_notes: [{ path: "Long.md", title: "Long", body: long, kind: "idea", tags: [], frontmatter: long }],
    });
    expect(brought.error).toBeNull();
    const longNote = await asFirst.from("notes").select("id, body, frontmatter").eq("source_path", "Long.md").single();
    expect(longNote.data).toMatchObject({ body: long, frontmatter: long });
    const longId = longNote.data!.id;
    // Edited to 500,000 characters of distinct words, more than search can index whole.
    const glyphs = "語文字書道山川日月火水木金土人心";
    const word = (i: number) => [...i.toString(16).padStart(5, "0").repeat(6)].map((digit) => glyphs[parseInt(digit, 16)]).join("");
    const edited = Array.from({ length: 16_129 }, (_, i) => word(i)).join("、").padEnd(500_000, "。");
    expect((await asFirst.from("notes").update({ body: edited }).eq("id", longId)).error).toBeNull();
    expect((await asFirst.from("notes").select("body").eq("id", longId).single()).data).toEqual({ body: edited });
    expect((await asFirst.from("notes").update({ body: `${long}!` }).eq("id", longId)).error?.code).toBe("23514");
    const tooMuchFront = await asFirst.rpc("import_vault_notes", {
      p_workspace_id: firstWorkspaceId,
      p_notes: [{ path: "Longer.md", title: "Longer", body: "", kind: "idea", tags: [], frontmatter: `${long}!` }],
    });
    expect(tooMuchFront.error?.code).toBe("23514");
    await admin.from("notes").delete().eq("id", longId);
  });

  test("R16 a second account cannot list, sign, fetch, add, record or delete the first account's vault images, nor list, sign or fetch its videos or a HEIC photo's copy, nor get an address for one by embedding it; sent again, one is recorded once", async () => {
    // The first account reads its own, and a second try at the same file, in any case, adds nothing.
    const own = asFirst.storage.from(vaultFileBucket);
    expect((await asFirst.from("vault_files").select("source_path, name_key")).data).toEqual([
      { source_path: "img/Diagram.png", name_key: "diagram.png" },
    ]);
    expect((await own.createSignedUrl(vaultImagePath, 60)).error).toBeNull();
    const fetched = await own.download(vaultImagePath);
    expect(Buffer.from(await fetched.data!.arrayBuffer())).toEqual(onePixelPng());
    const again = await own.upload(vaultImagePath, onePixelPng(), { contentType: "image/png", upsert: false });
    expect(again.error).not.toBeNull();
    const recordedAgain = await asFirst.rpc("import_vault_files", {
      p_workspace_id: firstWorkspaceId,
      p_files: [vaultFile(vaultImagePath), vaultFile(vaultImagePath, "IMG/diagram.PNG")],
    });
    expect(recordedAgain.data).toBe(0);
    // Once in, a file is never changed.
    const changed = await asFirst.from("vault_files").update({ byte_size: 2 }).eq("storage_path", vaultImagePath).select("id");
    expect(changed.error).not.toBeNull();

    // List, sign or fetch, directly or through the lookup that shows a note's embedded images.
    expect((await asSecond.from("vault_files").select("id")).data).toEqual([]);
    const targets = ["Diagram.png", "img/Diagram.png", "/img/Diagram.png"];
    expect((await signEmbeds(asFirst, firstWorkspaceId, "img/Note.md", targets)).map((file) => file.target)).toEqual(targets);
    expect(await signEmbeds(asSecond, secondWorkspaceId, null, targets)).toEqual([]);
    expect(await signEmbeds(asSecond, firstWorkspaceId, "img/Note.md", targets)).toEqual([]);
    const theirs = asSecond.storage.from(vaultFileBucket);
    expect((await theirs.list(firstWorkspaceId)).data ?? []).toEqual([]);
    expect((await theirs.createSignedUrl(vaultImagePath, 60)).error).not.toBeNull();
    expect((await theirs.download(vaultImagePath)).error).not.toBeNull();

    // Add a file to the first account's folder, or record one in its workspace.
    const planted = vaultFilePath(firstWorkspaceId, "planted.png");
    const upload = await theirs.upload(planted, onePixelPng(), { contentType: "image/png" });
    expect(upload.error).not.toBeNull();
    const intoFirst = await asSecond.rpc("import_vault_files", {
      p_workspace_id: firstWorkspaceId,
      p_files: [vaultFile(planted, "planted.png")],
    });
    expect(intoFirst.error).not.toBeNull();
    // Nor point a row in its own workspace at the first account's file.
    const pointed = await asSecond.rpc("import_vault_files", {
      p_workspace_id: secondWorkspaceId,
      p_files: [vaultFile(vaultImagePath, "stolen.png")],
    });
    expect(pointed.error).not.toBeNull();

    // Delete.
    const removedRow = await asSecond.from("vault_files").delete().eq("storage_path", vaultImagePath).select("id");
    expect(removedRow.data).toEqual([]);
    await theirs.remove([vaultImagePath]);

    const admin = adminClient();
    const rows = await admin.from("vault_files").select("source_path, byte_size").in("workspace_id", [firstWorkspaceId, secondWorkspaceId]);
    expect(rows.data).toEqual([{ source_path: "img/Diagram.png", byte_size: onePixelPng().byteLength }]);
    expect(await imageFilesUnder([firstWorkspaceId, secondWorkspaceId], vaultFileBucket)).toEqual([vaultImagePath]);

    // A video, sent and recorded as the import does, the second account cannot list, sign or fetch either.
    // The first bytes of a WebM video: enough for Storage, which does not read them.
    const clip = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]);
    const videoPath = vaultFilePath(firstWorkspaceId, "media/clip.webm").replace(/\.png$/, ".webm");
    const sent = await asFirst.storage.from(vaultFileBucket).upload(videoPath, clip, { contentType: "video/webm", upsert: false });
    if (sent.error) throw sent.error;
    const recorded = await asFirst.rpc("import_vault_files", {
      p_workspace_id: firstWorkspaceId,
      p_files: [{ path: "media/clip.webm", storagePath: videoPath, type: "video/webm", bytes: clip.byteLength, width: null, height: null }],
    });
    if (recorded.error) throw recorded.error;
    const [ownVideo] = await signEmbeds(asFirst, firstWorkspaceId, null, ["clip.webm"]);
    expect(ownVideo).toMatchObject({ target: "clip.webm", kind: "video" });

    expect((await asSecond.from("vault_files").select("id").eq("storage_path", videoPath)).data).toEqual([]);
    expect(await signEmbeds(asSecond, firstWorkspaceId, null, ["clip.webm"])).toEqual([]);
    expect(await signEmbeds(asSecond, secondWorkspaceId, null, ["clip.webm"])).toEqual([]);
    expect((await theirs.list(firstWorkspaceId)).data ?? []).toEqual([]);
    expect((await theirs.createSignedUrl(videoPath, 60)).error).not.toBeNull();
    expect((await theirs.download(videoPath)).error).not.toBeNull();

    // A HEIC photo and the JPEG copy it is shown by, the same.
    const heic = Buffer.from("\0\0\0\x18ftypheic\0\0\0\0mif1heic", "latin1");
    const photoPath = vaultFilePath(firstWorkspaceId, "media/photo.heic").replace(/\.png$/, ".heic");
    const copyPath = `${photoPath}.jpg`;
    for (const [at, body, contentType] of [
      [photoPath, heic, "image/heic"],
      [copyPath, onePixelPng(), "image/jpeg"],
    ] as const) {
      const put = await own.upload(at, body, { contentType, upsert: false });
      if (put.error) throw put.error;
    }
    const photoRow = { path: "media/photo.heic", storagePath: photoPath, type: "image/heic", bytes: heic.byteLength, width: 1, height: 1 };
    const recordedPhoto = await asFirst.rpc("import_vault_files", { p_workspace_id: firstWorkspaceId, p_files: [{ ...photoRow, previewPath: copyPath }] });
    if (recordedPhoto.error) throw recordedPhoto.error;
    const [ownPhoto] = await signEmbeds(asFirst, firstWorkspaceId, null, ["photo.heic"]);
    expect(ownPhoto).toMatchObject({ target: "photo.heic", kind: "image" });
    expect(ownPhoto.url).toContain(copyPath);

    expect(await signEmbeds(asSecond, firstWorkspaceId, null, ["photo.heic"])).toEqual([]);
    expect((await theirs.createSignedUrl(copyPath, 60)).error).not.toBeNull();
    expect((await theirs.download(copyPath)).error).not.toBeNull();
    // Nor record a photo of its own whose copy is the first account's.
    const ownHeicPath = vaultFilePath(secondWorkspaceId, "mine.heic").replace(/\.png$/, ".heic");
    const borrowed = await asSecond.rpc("import_vault_files", {
      p_workspace_id: secondWorkspaceId,
      p_files: [{ ...photoRow, path: "mine.heic", storagePath: ownHeicPath, previewPath: copyPath }],
    });
    expect(borrowed.error).not.toBeNull();
  });
});
