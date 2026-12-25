# 0044: One page shell and one list

Date: 2026-12-25. Every page had been designed alone: six title styles, four list rows, three date formats, a frame header that held nothing, and menus that each looked different. The owner works at 2000px and on a phone and wants the content first.

- **One bar, owned by the page.** `components/shell/page.tsx`: 48px, sticky, the sidebar's toggle, the title with its count, the views as tabs, the filters, then at the right search, sort and one primary action. The frame's own header is gone; New capture and Search (with their keys) are the sidebar's first two rows and the keys panel sits beside the workspace menu.
- **Three page types.** `list` 60rem, `document` 40rem starting on the list's left edge so a title never moves between pages, `canvas` edge to edge. `wide` (72rem) is not a fourth type: it holds a note and the essay steps until they are rebuilt.
- **One row.** `components/shell/row.tsx`: 36px (44px on a phone), the kind's mark, the title, one quiet fact, at most two tags then "+n", a tabular date. The whole row is a link; up, down, Home, End and Enter; actions over the date under the pointer or the cursor; one menu a right click or a held thumb opens. Used by Inbox, Sources, Primitives, Atomic Essays, a tag and Home.
- **One date.** `lib/when.ts`: "now", "12m", "3h", "2d" within a week, then "22 Dec", with the year only when it is not this one.
- **Search narrows as it is typed.** Each word matches from its start (`quest` finds "question"); the count reads "36 of 562" and keeps the room of its longest form. A set filter shows its value on the selection's ground, with one Clear.
- **One menu pattern** in `ui/dropdown-menu.tsx`: 32px items, 16px icons, groups with separators, shortcuts right-aligned and hidden on a phone, destructive last and alone, focus back to the trigger. The workspace menu lost its submenus and the Members item that did nothing.
- **Tokens.** Type roles caption, ui, body, reading, title, display; spacing `step-1` to `step-7`; sizes bar, row, control, touch. `cn` is taught them so a role is never dropped beside a colour.

**Rejected.** A bar in the frame fed by the page: it cannot be drawn on the server, so it would arrive late. A centred document column: the title would jump 160px between Home and a list. A "…" on every row on a phone: a column of dots; the row is held instead. A "…" in the bar with one item in it. A reserved, invisible Clear: a hole in the bar.

**References.** Linear's issue lists (Mobbin, found by the coordinating session): taken, the title and view tabs in the bar, filters beside them, display controls at the right, the list starting directly beneath with no second header, and New and Search at the top of the sidebar. Not taken: Linear's full-width rows, since a title and its date 1,700px apart cannot be read as one line.
