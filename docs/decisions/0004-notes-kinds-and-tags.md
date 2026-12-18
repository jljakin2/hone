# 0004: Notes, kinds and tags

Date: 2026-12-14. Card 4.

## Chosen

- **Three tables, each in a workspace.** `notes`, `tags` and `note_tags`. A note has a title, a body, an optional source, a kind and `in_inbox`. Row-level security is on all three. A person can read and write rows only in a workspace they are a member of, checked against `workspace_members` as card 3 does. Signed-out visitors get no grants. Members may update only a note's title, body, source, kind, inbox flag and edit time, never who made it or its workspace. `note_tags` has foreign keys on the workspace as well as the note and the tag, so a note cannot carry a tag from another workspace.
- **The kinds are the five in `docs/product.md`:** idea, question, quote, story, experiment. They are a text column with a check, not an enum, so adding one later is one line.
- **The inbox is a flag, not a kind.** A note jotted in a hurry has a title, no kind, and `in_inbox` on. The database will not let a note out of the inbox without a kind. "Move to Notecards" sets both in one save.
- **The body is plain Markdown in a textarea**, stored as typed. The browser sends line breaks as CRLF; they are saved as LF, so an exported note matches the vault it came from. There is no Markdown renderer and no rich-text editor. (Superseded for the editor by decision 0022: the body is still stored as typed.)
- **Search is Postgres full text** over the title, body and source (English stemming, a GIN index, web-search syntax), as Supabase recommends over `LIKE`.
- **Tag names are unique per workspace, ignoring case.** Making a tag that already exists in another case uses the existing one.
- **Saving is explicit.** A Save button with "Saved" after it. Tags are the exception: each add or remove saves straight away, as in Front's and Fabric's pickers.
- **Filters live in the URL** (`/notecards?kind=quote&tag=…&q=…`), so a filtered list can be linked to or bookmarked.
- **The shell (decision 0002, owner's choice):** one sidebar that collapses. Open, it is Option A: workspace, search, new note, named sections, members and sign out. Collapsed, it is Option B's icon rail, with a tooltip naming each icon. A toggle button, the rail edge and Ctrl+B (⌘B on a Mac) switch it, and a cookie remembers the choice. On a phone it opens as Option A's menu sheet. It is shadcn's `Sidebar` with `collapsible="icon"`. Every signed-in page, the home page included, sits in it through the `(app)` route group.
- **While the frame loads, a skeleton holds its shape:** the same sidebar, header and page column in shadcn `Skeleton`s, with no spinner. The server reads the sidebar cookie before the slower sign-in and workspace reads, so the skeleton already shows the writer's sidebar. In the first static paint, before the server has the cookie, a few lines of inline script read it and fold the skeleton to the rail, so the sidebar never jumps.

## References (Mobbin)

- Linear, the expanded sidebar with workspace, search and new-note in one row above the sections: https://mobbin.com/screens/46088879-314c-405c-88b5-eb7820c05efb. Mobbin had no shot of Linear's collapsed rail. The rail follows shadcn's icon sidebar, which works the same way.
- Obvious and Evernote, a list beside a sidebar, each row a bold title over a muted line of details: https://mobbin.com/screens/bc69ec4e-5c67-455d-9d29-d62b5d38c34a and https://mobbin.com/screens/3b0f9ead-ee74-493b-9785-dec2d238319a.
- Lightfield, property rows (label on the left, value on the right) between the title and the body: https://mobbin.com/screens/e7e29b92-a39d-4eb4-8d31-ac3ee2c01849. Kind, source, date and tags use this.
- Fabric's "Choose tags" and Front's tag dropdown, one field that searches the writer's tags and makes a new one: https://mobbin.com/screens/5816968d-0a42-4eb8-b461-bf156b29d8d5 and https://mobbin.com/screens/960b2e39-60f6-48bd-a7a2-ca1181b2e655. Evernote's chips under the note: https://mobbin.com/screens/2400dda3-acda-4fc5-9ae8-5be3fe31eb44.

## Rejected

- **Coloured tags** (Dovetail, Luma). The base has no colour by design, and colour alone would carry meaning.
- **A dialog to name a new tag** (Base UI's creatable example). Choosing `Create “name”` from the list makes it at once, which is one step fewer.
- **Autosave on every keystroke.** It needs conflict handling that the shared-workspace card will bring. A Save button is honest until then.
- **The note list beside the open note** (three columns from `docs/design.md`). The middle and right columns hold links and stepping stones, which are card 5. This card opens a note on its own page; card 5 can put the list beside it.

## Not built

The Essays section is in the sidebar, greyed out: it has no screen until the writing cards. The workspace name links home rather than switching workspaces.
