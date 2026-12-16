# 0014: Home and the sidebar

Date: 2026-12-16. Sent back by the owner after his first look at the live app: home still held the shell comparison, the sidebar had no hierarchy, and import, export, theme, members and sign out sat in a pile at its foot.

## Chosen

**Home is where work starts.** The essay last changed comes first, alone in a card: its claim, the step it is on and when it was edited, and one button, "Continue at Arrange", that opens that step. It is the only primary button on the page. Below it, quieter: the other essays in progress, each linking to its own step; what waits in the inbox, with the count; and the notes touched last. A writer with nothing yet gets one first step: New note, with Start a piece and a link to import a vault beside it. The `/shell` comparison, its tests and its sample data are deleted.

**The step a piece is on** is worked out from what it holds, with no new column: anything written means Write, then cards on the board mean Arrange, then gathered notes mean Gather, otherwise Ideas (`src/lib/pieces/step.ts`).

**The sidebar has three tiers.**

1. The workspace menu at the top. It holds everything about the workspace and the account: the signed-in email, Members, Import notes, Export notes, Theme, and Sign out last.
2. New note and Search notes, in the muted colour: things you do from anywhere, not places.
3. After a gap twice the space between rows, the places in the foreground colour: Home, Inbox (with the count of notes waiting), Notecards, and Essays with up to five essays in progress indented under it, quieter again. An essay with no claim reads "No claim yet" in italics, as the essays list shows it.

The foot of the sidebar is empty. The rail keeps the same order and gap, and the workspace menu opens to its right. On a phone the sheet is the open sidebar.

**You always know where you are.** The current place is filled and has `aria-current="page"`. On a piece's pages Essays is filled and the piece under it is the current page. A note marks Inbox or Notecards, whichever it is filed under. Import and export mark the workspace menu. Every place's page has its name as its heading and in the tab: "Home · Hone", "Inbox · Hone" and so on. A note's tab is its title, and a piece's is its claim and step, "Think on paper first · Write · Hone", cut at a word near 48 characters; a piece with no claim reads "No claim yet" (and a note that cannot be read, "Untitled note").

**The page column's width comes from the address.** Notes and a piece's pages get the wide column, everything else the reading column (`src/components/app-frame/frame-column.tsx`). Every step of a piece, and Start a piece, put the step bar and the claim at the same left edge.

**Search notes is a search.** It opens Notecards with the cursor in the search field, and on Notecards it moves the cursor there without reloading.

## References (Mobbin)

- Linear, sidebar and workspace menu ([e8fe60b4](https://mobbin.com/screens/e8fe60b4-6db4-4485-99b8-3395d69ea7db), [f81c0f0b](https://mobbin.com/screens/f81c0f0b-aaf3-45a0-9985-d79c9b0c0cca), [b67521b4](https://mobbin.com/screens/b67521b4-2e36-473d-ab67-81b33a6bbbe7)). Taken: the workspace name with a chevron as the one menu for workspace and account, places as plain rows, groups set apart by space instead of rules. Not taken: the "Your teams" and "Try" labels, and search and new note as icons beside the workspace name, which would not survive the rail.
- Arcade, workspace menu ([fa26dbf7](https://mobbin.com/screens/fa26dbf7-16e3-4366-be9f-a5a9cfad1fe5)). Taken: email as the menu's label, then the items, then Sign out last after a separator.
- Notion, home and sidebar ([83bc0e57](https://mobbin.com/screens/83bc0e57-543c-4fda-a646-a26252f1099b), [41ffb1f0](https://mobbin.com/screens/41ffb1f0-3828-452f-ac0b-520f84322668)). Taken: Home as a place in the sidebar and recent work as home's content. Not taken: the library table and the promotion cards in the sidebar.
- Craft, All Docs ([174b04f5](https://mobbin.com/screens/174b04f5-d5cc-4d0a-97a1-6bf8417c3407), [6cbca1f6](https://mobbin.com/screens/6cbca1f6-b5e9-4e23-af22-3ab1c01b8b63)). Taken: rows with a title and a muted time at the right. Not taken: thumbnail cards; writing is text, and cards make the chrome louder than the work.
- Things 3, sidebar and Today ([f71276dd](https://mobbin.com/screens/f71276dd-48af-4fb8-b622-a177154050ff), [90c38f00](https://mobbin.com/screens/90c38f00-297f-4e9d-97d0-4961fbcc61c3)). Taken: hierarchy from space and weight alone, the count at the right of Inbox, projects nested quieter under their area, and a large title over the work.
- Reflect ([022a2725](https://mobbin.com/screens/022a2725-10b8-47a8-83ec-3b10206d9bf4)). Taken: capture and search at the very top. Not taken: the setup checklist in the sidebar.
- Bear ([192baa1d](https://mobbin.com/screens/192baa1d-4e66-488f-9f45-8d9d61ecb072)). Taken: very few top-level rows, the selected one filled.
- Readwise Reader, iA Writer and Arc were searched for; Mobbin had no screens of them.

## Rejected

- **A "New note" button on home.** The sidebar already has it, and home keeps one primary action.
- **A busy meta line under the essay to continue** (step number, idea and note counts). The step and the date say enough; the button says where it goes.
- **Smaller type for the essays under Essays.** They are told apart by indent and colour, so the claims stay at reading size.
- **Letting a page say it is wide** (a `data-page` attribute the frame matched with `:has`). Next keeps the last page in the document, hidden, so a wide page left Home wide after it.
- **A stored step on each piece.** It would need a migration and could drift from what the piece holds.

## Not built

There is no members page and no way to invite. The Members sub-menu lists who is in the workspace. Search still opens Notecards, where the search field is.
