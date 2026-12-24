# 0042: The sidebar in two groups, Library and Views

Date: 2026-12-23.

- **Home stands alone, then two named groups.** Library holds Inbox, Sources, Primitives and Atomic Essays: what the writer collects and makes. Views holds Graph: ways of looking at it, with more to come. Views is the owner's word. Library stands for his working word "stuff", which he did not mean as a label (lesson of 2026-12-24).
- **shadcn's own group parts.** Each group is a `SidebarGroup` named by its `SidebarGroupLabel`, so a screen reader announces "Library" and "Views". All three sit in the one "Sections" navigation, in reading order.
- **On the icon rail a divider stands in for each label.** The label has no room there. Tooltips, the inbox count and the essays in progress are as before.
- **The command menu uses the same headings.** "Go to" keeps Home, then Library, then Views, then Commands.
- **The loading skeleton has the same groups, and holds room for the essays in progress.** The sidebar notes on the device how many it listed, and the skeleton shows that many rows before it is painted, so Views does not move when the sidebar arrives. On a device's first load, or when the number changed elsewhere, it moves once.
- **Graph links to `/graph`**, the page the graph card (`graph-as-a-map`, decision 0041) built. That card listed Graph last in the one flat list; merged here, it is the one row under Views.

**Rejected.** Collapsible groups: six rows do not need hiding. Upper-case labels: nothing else in Hone shouts. A heading-less Home row in the command menu: it read as one of the recent notes above it.

**References (Mobbin).** Notion's sidebar, small grey group labels over plain rows (974d66d2): taken. Obvious, quiet labels under the main list (98b11e94): the quietness taken, the collapsing not. Evernote, groups parted by space alone (6bbb0105): not taken, the owner asked for named groups; the rail's divider is the nearest to it.
