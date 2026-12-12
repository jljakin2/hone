# 0002: App shell options

Date: 2026-12-12. Card HON-1. Not yet decided: the owner picks one of the two options.

## Built

Two shells, each a real page holding the same sample (five notes, one open). Each responds to the real viewport. `/shell` shows both side by side, framed at desktop and phone width, beside the Mobbin screens they were judged against.

- **Option A, Linear frame (`/shell/a`).** A full sidebar. At its top: the workspace switcher, search, and new note in one row. Below that the sections, each named. At its foot, a Members group with you and a dashed place for a second member. The list and the open note sit beside the sidebar. On a phone the sidebar moves into a menu sheet, and the screen shows the list or the note.
- **Option B, Quiet rail (`/shell/b`).** A narrow icon rail with the workspace mark on top and the members at the foot. A command bar across the top holds search and new note. Section names live in each icon's accessible name and tooltip. On a phone the rail becomes a bottom tab bar with search as its own button, as in Linear Mobile, and the header holds the workspace, the members and new note.

## How they differ

- **A** names everything all the time. It is easier to learn and has room to grow, for more sections, a second workspace, or members as a list. It costs 288 px of width on every screen.
- **B** gives that width back to the writing. It costs the section names, which become icons to learn, and the place for members is smaller.

## Sections

The docs do not list the main sections, so the shell uses the smallest set `docs/product.md` supports:

- **Inbox**, from "Collecting".
- **Notes**, from "Collecting".
- **Pieces**, from "Writing a piece". "Piece" is the working word until the owner picks the one users see.

Tags, sources and stepping stones are ways into notes (`docs/design.md`, "The note screen"), not sections. The whiteboard is out of this card.

## Rejected

- **Two tabs across the top.** Ruled out by the owner in `docs/design.md`.
- **Fixed-width boxes to fake phone width.** Breakpoints follow the viewport, so a phone-width box on a desktop page would still get the desktop layout. The comparison page frames the real routes instead.
- **A `⌘K` hint in option B's command bar.** There is no command menu yet, and a shortcut hint that does nothing would mislead.

## Not built

Search, new note, the workspace switcher and the Inbox and Pieces links are placeholders: they show where each control lives and do nothing yet.
