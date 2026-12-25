# 0043: The vault sorts itself

Date: 2026-12-25. The owner's vault came in before Hone read its folders, and 0039 left the sort behind a button he never pressed and should never have needed: Sources and Atomic Essays were empty, 107 tag files were listed as primitives, and they made 3,328 of the graph's 3,789 lines.

- **No button.** The signed-in layout checks, on every full page load, for imported notes not sorted yet (one row asked for). If there are any, the page is held back, "Sorting your vault…" shows, the same all-or-nothing database call runs once, and the page is read again, sorted. Nothing unsorted is drawn, and the page behind stays asleep, so an unsorted graph cannot keep its places.
- **Two tabs at once leave one sorted vault.** Migration `20261225090000` gives `sort_vault_notes` a lock for its workspace; the second call waits, finds nothing waiting and changes nothing. It also refuses a workspace the caller is not in. Test A21 leaves a vault unsorted, opens two pages at once, and takes the vault back out byte for byte.
- **A failure says so.** Nothing has changed, the page opens as it was under "Your vault could not be sorted", and the next page load tries again.
- **What is not a primitive is not listed as one.** A tag file or template that has to stay a note (an atomic essay uses it, it holds an image, or the writer gave it a kind, tag, source or link) goes to the inbox, off Primitives and off the graph. A file in no folder Hone knows is still an idea, as in 0039. A note made in Hone has no path and is never touched.
- **The graph is laid out again, once.** The same call clears the workspace's kept places, which were worked out with every tag file a node; the migration clears them all once as well, in case a vault is sorted before it lands.
- **The Import page says what is where**: the shelf rows, read from what is there now, under "Your vault, sorted", and any tag files and templates in the inbox by name.
- **Closer, and less crowded.** The closest zoom is 1200%, not 500%. A node grows with the zoom to the power 0.3 past 100% (it was 0.62 throughout), so the most linked primitive is 34px across at the closest, not 44px at 500%, while linked nodes stand 360px apart, not 150px. Titles grow from 11px at 400% to 14px at the closest. Every node in view is named from 600%.

**Rejected.** Sorting while a layout renders: Next.js does not let a render change data. Sorting in a migration: the sort reads each file as the import does, in the app's code. Hiding tag files with a filter in every list: one missed list would show them again. Showing the page first and sorting under it: he would see the hairball once more.

**References.** Mobbin could not be reached from this session. The graph's reference is Obsidian, by the owner's direction (0041). The Import page reuses the import's own summary rows; the waiting line and the failure are plain text and shadcn's alert.
