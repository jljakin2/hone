# 0044: A place to manage tags

Date: 2026-12-25. The owner had 107 tags from his vault and asked "how the hell do I edit and manage the tags?" There was nowhere to.

- **One quiet list.** "Tags" sits in the sidebar's Library group and the command menu. The page is a title with the count, one primary action (New tag), a search field, a sort (most used, A to Z, never used first) and a dense list: name on the left, how many items carry it on the right, in tabular figures. The column is 720px wide at any screen width. A row opens the tag's items, which is the list that was already at `/tags/[id]`, now with a way back.
- **Actions stay out of the way.** Rename and a "…" menu show on a row on hover and on focus, and always on a phone. The menu is grouped: Open; Rename, Merge into…; Delete, last and red. Rows take the arrow keys, E or F2 to rename, M to merge, Delete to delete.
- **Rename in place.** Enter saves, Esc cancels. A name another tag has opens the merge instead of an error.
- **Merge says what it will do first**: how many items take the tag, how many already carry both, the total after, and what happens to the vault file. It cannot be undone, and says so.
- **Delete asks, then offers Undo** in a toast for six seconds (Ctrl-Z too). The undo puts back the tag, every item it was on and its file.
- **Each change is one database function** (migration `20261225140000`): `rename_tag`, `merge_tags`, `delete_tag`, `restore_tag`. They run as the caller under row-level security, check membership outright and take one lock per workspace, so a change happens whole or not at all and two at once happen in turn. Test R19 shows a second account can do none of them.
- **The vault follows the tag, as Obsidian does it.** A tag from a vault is a file, and notes carry it by linking to that file. A rename renames the file and rewrites the `[[links]]` to it in notes, tag files and templates, so the export differs from the vault by the name alone (asserted in A21). A merge points the links at the kept tag's file, or hands it the file when it has none. A merge or a delete drops a tag file with no text; one with text stays in the export, tied to no tag. A rename to a name that cannot be a file's name, or that another file has, is refused with the reason.

**Rejected.** A colour per tag (Bonsai, Typefully): tags here are words. A settings page: tags are the writer's library, not configuration. Leaving note text alone and adding frontmatter on export: the vault would no longer match itself. A new toast dependency: shadcn's toast on Base UI, already installed, does it. An undo for merge: which items carried which tag is gone once they are one.

**References (Mobbin, found by the coordinating session).** Programa "Manage tags": inline rename, count on the row, delete at the row's end. Braintrust settings, Tags: a plain list page with one primary action top right. Typefully manage tags: click to edit a name.
