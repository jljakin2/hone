# Hone: screen design

Decided by the owner in a wireframe session on 2026-12-11. This is the starting point for every screen card. Where it is silent, search Mobbin and propose; do not invent from memory.

## The shell

Not two tabs across the top. The owner wants what Linear does: a sharp, simple frame that holds a lot of information without showing it all at once, and that still works when other people join a workspace.

Undesigned beyond that. The first card settles it. Expect a left sidebar with the workspace, the main sections, and search or a command menu.

## Lists

Every list of the library is a table: Sources, Primitives, Atomic Essays, Inbox, and what a tag is on. It is read in one order of weight (decision 0060): the page's title, then its groups, then the columns' names, then a row's title, then its details.

- **The title** is in the page and the largest thing on it, with how many there are quiet beside it. The bar over it holds only controls.
- **One edge.** The page's title, the columns' names, the groups' names and every row's words start on one line, and the last column ends where the page does. Whatever shows only on hover (a box to tick, a "…") takes no room at rest: it comes up outside the words, in the page's 1.5rem margin or on a card's corner, and nothing moves. A window under 768px has no such margin, and a thumb does not hover: there the "…" is always in the row, and boxes come only once "Select" has ticked the first, with the titles making room.
- **The bar** closes up where the page beside the sidebar is short: Display and the page's one action become their icons, a dot on Display says a filter is set, and the views give way while the bar offers an Undo. No page scrolls sideways at any width.
- **Icons** (one map, `components/shell/icons.tsx`) mark each place, each kind of thing and each section: 16px, 14px in a quiet meta line, stroke 1.5, muted, never amber or a colour. The icon stands on the one edge, and its words one slot (16px and 8px) in from it, the same beside a page's title, a group's name, a card's title and a row's title; a column's name, having no icon, starts on the edge. A phone's quiet line starts under the title's words.
- **The columns** are named once, in the quietest words on the page, on a line that stays at the top. They are aligned down the page and spread over the list's width, 60rem and 80rem on a large screen; counts and dates are at the right. A click on a name sorts by it, and again turns the order about: the same sort the Display menu sets. The column a list is grouped by is left out, since its headings say it.
- **A group** is its name and its count on a line across the table, and stays under the columns' names while its rows pass.
- **A row** is one line: its title in regular weight, its details smaller and quieter. A click anywhere on it opens it. No coloured shapes: those are the graph's. Where there is no room for columns, as on a phone, a row is its title over one quiet line, and nothing scrolls sideways.
- **Ticking rows.** A box comes up in the margin of the row pointed at, and all of them stay once one is ticked. Shift and a click ticks a range, the box in the headings or Cmd or Ctrl+A all that are listed, Escape none; on a phone "Select" in a row's menu ticks the first. A bar at the foot of the list says how many, with Select all, Add tag, Remove tag and Delete, and a right click on a ticked row offers the same. One Undo brings back everything a delete took, and it stays in the bar for thirty seconds whatever else the bar says, through the list being read again and a reload. A row a search or a filter has taken off the list is never touched.
- **Display** is the one menu in the bar that groups, sorts and filters a list, and hides and shows its columns, which is remembered for each list. What is filtered shows in the bar, each with a way to take it off.
- **A right click,** or a held thumb, on a row, a tag, a place in the sidebar or a node of the graph opens its menu at the pointer. The "…" of the same thing holds the same actions.
- **Cards.** "View" in the Display menu shows Primitives, or what a tag is on, as a table or as cards, remembered for each. A card is a title in the page's own size, up to eight lines of the note's own words (never its day, Tags line, repeated title or Source section; with no words, none), and quiet under them its source and tags. Where a note keeps no source, the first line of its Source section stands for it, unless that is a bare web address. The groups are the same, by kind, source or tag, each a heading over a grid in the table's own column, so nothing moves from one view to the other: three to a row on a large screen, two on a laptop, one on a phone, and the rows of a group are one height. Ticking, the menus, the keys and the bar are the table's. Grouped by tag, a primitive stands under each tag it has, and is ticked in all of them at once and counted once.
- **A plain list,** one line and its one fact, is for a narrow pane or a short list: the tags, the primitives with no links, Home's essay in progress, the first rows of each list on Health. A group in one can end after a few rows, with "See all" in its heading.
- **An empty list** is one line where its first row would be, and the one thing that starts it (decision 0050). Over the line there is one small painted plant (decision 0066): a sprig in bud where nothing has been kept yet, a flower where the writer has cleared Not linked yet, and the same flower smaller for the inbox. A search or filter with no matches, a load, an error, a side panel and the essay steps have no plant.
- **The sprig beside "Linked"** (decision 0066), in the details of a note and of an essay, comes after the count and is no taller than the line: a leaf for each link, up to five, and nothing with none. It changes with the count, does not move, and is nowhere else the word is used.

## Motion

What the writer does with a pointer shows where it went (decision 0065), over a page that has already changed. A thing deleted, filed or left unlinked goes to the bar's Undo, its toast or its place in the sidebar, and an undo brings it back from there. A link or a tag lands in the Linked list, on the stepping stones or on the tag line. 200ms, and nothing waits for it. Keys, typing, searching, sorting and turning a page move nothing. Home has no motion of its own: only a note deleted from its cards goes and comes back, as from any list. With motion turned down things fade and nothing travels. Marking an atomic essay done is the one big moment: "Done", on the highlighter pass as it is drawn, for about a second and a half.

## The graph's colours

The marks of the three things are told apart by shape first: a square, a dot, a hexagon. Their colours are seven shades, each a token with a value for light and one for dark. Settings gives Source, Primitive and Atomic Essay a shade each, shown in the shape it will have, with one Reset; the graph and its legend follow at once. Shapes are not a setting. Nothing outside the graph and its marks takes these colours.

## Tags

One column of every tag with how many things carry it, to search, and beside it what the picked one is on, by kind. Picking one of those reads it there, under the tag's name still, with Back to the rest and "Open" for its own page. In a window under 1024px and on a phone the pane takes the list's place, with a step back.

## Home

Whether the writer is getting on, then their own old thinking (decision 0055, which replaces the home of 0014).

- **A year of days** first: a count of the primitives written, and a grid of the days, each filled in the terracotta by how much was done on it. It opens on the year up to today; each earlier year is one press away. Pointing at a day or tapping it says what was done, in the line under the grid. On a phone the year is two halves, one under the other, so all of it is seen at once.
- **The numbers:** primitives written, links made, sources added and essays finished, this week, this month and this year, each beside the whole of the one before. A row with nothing in two years says so in words, not in six zeros.
- **One quiet row** back to the essay in progress, only when there is one.
- **On this day,** what was written on it in earlier years, or the nearest within three days, and under it three primitives at random. Each note is the card Primitives shows, with the same menu and nothing to tick; what was written on a day says in its last quiet line how long ago that was. Three cards fill the page's column, and there is one to a row on a phone; all are one height. A day shows its first three, and the rest take their places among the others, the latest year first. The heading says how many were written, or how many primitives there are to draw from. Shuffle brings three others in the same places, so nothing moves.
- **A day is the day the writing was done.** A vault file's own date line, or for what is made in Hone the day it was made. What an import did is never a day's work: a file with no date line, and a link the import made, count on no day.

## Not linked yet

Every primitive with no links, under Views (decisions 0057 and 0058; a link to an essay written in Hone is a link, being gathered for one is not): the ones Hone has the strongest candidates for first, and how many there are beside the title. On a computer the list is on the left and the picked note on the right, to read, and it is worked by keys: step, suggest, add, dismiss, leave unlinked, undo, open. No suggestion is shown or read, not even one kept from before, until the writer presses "Suggest links" (S), which shows those kept or asks the model. "Suggest as I go", a switch in the bar, off until turned on and then remembered, asks for each note as it is stepped to (decision 0060). Each key is shown on its control. Linking a note takes it off the list and shows the next. In a window under 1024px and on a phone, a row opens the note's page, with "Suggest links" and the same switch under the words, two arrows in its bar and "Leave unlinked". Those left unlinked are one press away in the bar, each with Put back.

## Health

Where the graph needs work, under Views (decision 0062). Words and counts, no charts and no boxes. Nothing on it asks a model.

- **Four numbers** in a line at the top, two by two on a phone: primitives, links, links per primitive, and the share of primitives with no links, each over how it has changed in 30 days. Quiet, so the lists are what the eye goes to.
- **The lists,** in one order: primitives with no links, primitives with one link, sources whose primitives link to nothing outside the source, tags used once, primitives that repeat another, and atomic essays with no primitives. Each is a group with its count, its first four rows, and "See all" beside the count where there are more (at the edge on a phone). No links goes to Not linked yet; each of the others opens in full on a page of its own, a table as in the library, with the way back in the bar. Tags used once stay a plain list.
- **A row** says after its title what makes it worth a look: what its one link is to, what the tag is on, what it repeats and how. It opens the thing, and its menu is the one that thing has in its own list.
- **A list with nothing in it** is one quiet sentence under the others, with no heading.

## The graph

Obsidian's graph (decisions 0041 and 0052), and the place to link notes by hand (decision 0061).

- **Not linked yet,** in Layers, keeps the primitives with no links at full strength, named as soon as there is room, and fades the rest, but for their own lines and what has just been linked. The count beside its name is the one on the page of that name. It is off until chosen, then remembered.
- **To link two notes,** drag from the small + beside the node pointed at or picked, and let go on the other. The line is dashed after the pointer and whole once it is on a node that will take it. Dragging the node itself only moves it. "Link to…", in a node's menu and its details, does the same without a drag: the next item picked or found is the other end. Escape or Cancel stops it. While a link is being made nothing is faded.
- **A right click on a line** offers "Remove link". A line to a primitive's source, or to an essay written in Hone, is changed on its own page, and its menu goes there.
- **Each is undone** from a toast at the foot for eight seconds, or by Cmd or Ctrl+Z. Nothing on the graph moves when a link is made or removed.
- **Focus** puts one item in the middle and arranges the rest round it (decision 0067): what it came from below, what was made from it above, each two steps where there are two, and what is only linked to it beside. An essay also has, under Close to it, not in it, the primitives close to it but not in it, each with how many of its links lead there. Pressing any card puts that one in the middle. A step is one row until "more" is pressed, and a line is drawn only between cards that are tied. On a phone the groups are one column under their names, and it opens on the item.
- **Many links, no atomic essay,** in Layers, keeps the primitives with three links or more, their own source not counted, that no atomic essay uses.

## The note screen

The words first, with what they are tied to beside them on a computer (decision 0060, which overrules the "alone" of 0046).

- **The page.** The title and the words in one reading column in the middle of the page, 65 to 75 characters a line at every size: 17px type in a 580px line, 18px in 620px from a laptop up, 20px in 700px on a large screen, and the title grows with them. A heading in the words is a clear step above them (1.15em, then 1em, then small and grey), with more room above it than below; the #s of the one being typed hang in the margin, so its words never move. A `[[link]]` to another note reads as its words (the note's name, without its folders), quietly underlined, and opens the note on a click, or on Cmd or Ctrl+Enter with the cursor in it; one that leads nowhere is grey and dashed. It reads so with the cursor in it too, so moving through a line moves nothing; the brackets show once the writer changes something inside it, until the cursor leaves. An empty line between two paragraphs is drawn as the space between them, about half a line. A fenced block is a grey block in code type; its fences keep their lines as the block's margin and show only with the cursor in the block. While a note loads, its place is drawn in the note's own shape, and the bar's two controls are there from the first frame.
- **One quiet line under the title.** What kind of thing it is; the day; where it came from. Each is a button or a link, and reads as plain words until pointed at.
- **Tags** on a second quiet line, as small chips. The + opens every tag the writer has, with a search and a count beside each, and makes the tag typed if there is none.
- **Details, open on a computer.** A panel on the right, in this order: the stepping stones; every tag the writer has, to search and tick, in a short list that scrolls by itself; for a source its primitives; what is linked, each with Unlink, and "Link a primitive…"; the atomic essays that use it. One button at the right end of the app's top bar, beside the "…" menu, and Cmd or Ctrl+Shift+\, close and open it, and it stays as it was left on the next note. It opens by itself only where the words have room beside it (1280px). The reading column moves over to the middle of what is left and keeps its width. It is the shell's one details panel (decision 0049), which an essay's Outline and Order use too: the same head, close, key and memory. Where the panel is too narrow for the map, and in a phone's sheet, the stepping stones are an outline.
- **Suggested links** (decision 0056) sit in the details, under what is linked: "Suggested by Hone", a section that folds. Opening a note, other than from Not linked yet, folds what was picked for it before behind that heading; with none kept there is "Suggest links" under the same heading, whether or not it has links. But for the logo and an essay's "Done" (Motion), the heading is the one place amber shows in the working app: always "Suggested by Hone", on the highlighter pass, over the offer, the search, the picks and an empty answer alike (decision 0064). Up to three of the writer's own notes, each its title, how it starts and one quiet line of what the two share; a press opens its words in place. Add links it, the × dismisses it on this note for good, with an Undo until the next choice, and the next one takes its place. That line holds at most two facts, read by plain code from the writer's own notes (decision 0063): a note both link to, tags on both, the same source, or up to three words in both, in that order. With nothing shared there is no line, and no model ever writes one. A model picks the notes, and is asked only by that press, or on Not linked yet while "Suggest as I go" is on: "Searching…", then the picks, or "Found no notes to suggest for this primitive."; "Suggestions didn't load", with Try again, is said only of a real failure.
- **Deleting** goes straight through from the "…" menu, as from a list: nothing asks first. The writer is taken back to the page they came from, or the list the note was in, and a toast at its foot offers Undo for eight seconds, which Cmd or Ctrl+Z also takes. An undo puts the note back whole (tags, links, its place on the graph) and opens it. After that it is gone.
- **A vault's own lines are not words.** A file's day, its "Tags:" line, the heading repeating its name and its closing "Source" section show as the date, the tags, the title and the source. They stay in the text, out of sight, and are rewritten there when the writer changes a tag or the source. Which lines those are is read from the file as it is imported, before anything can be typed: a line the writer types later, on any surface, even "Tags: …" on the first line, is their words and always shows. A note made in Hone has none.

Stepping stones: the current note in the middle, linked notes around it, and their links one step further. Each stone near the centre shows its title. The writer can pick two stones and start a piece from them.

## Writing a piece

A step bar shows the four steps. The working claim stays pinned under it on every step and can be changed at any time.

**1. Ideas.** One column, centred. A large field for the first guess at the claim, then a list of one-line ideas with a blank row at the end. Notes can be opened from here.

**2. Gather.** Three columns. Left: tags with tick boxes and counts. Middle: notes under the ticked tags, each with Add; below them, in a visibly separate section, notes suggested by Hone, each with Add and Dismiss and a line saying which idea it sits near. Right: stepping stones around what has been picked, and a count of what is gathered.

**3. Arrange.** A free whiteboard, with the feel of Mural. The writer's ideas are one kind of card and gathered notes another, and they must be tellable apart without colour alone. Cards not yet placed wait in a tray at the side. The writer can draw arrows between cards, group cards, and write on the board. Order for writing comes from the arrows, as a flow or tree. A small tool bar sits at the bottom.

**4. Write.** Three columns. Left: the points in order, from the board. Middle: a free page where the writer types normally. Putting the cursor in a sentence marks it and opens a box directly under it for a second try, with two buttons, keep first and keep second, and a link to that sentence's history. Right: the cards for the current point, with a button to open the stones.

**The panel.** Every step opens with the panel a note has, from 1280px: the local graph (what the essay is linked to, then what it gathered), every tag to tick, and what it is linked to, with "Link a primitive…". Arrange's Order and Write's Outline take its place while they are open, and it is there again on the next step. The page makes room: Ideas, Gather and Write share one centred column with one left edge, so changing step moves nothing sideways; the column stands in the middle of what the panel leaves, and narrows where that is less than its width. The board gives the panel its side. Closing any of them leaves the page with none. A phone opens it from the "…" menu.

## Known risks

- **Finding sentences.** The free page has to know where sentences start and end as the writer types. It will sometimes be wrong; the writer needs a way to correct it.
- **The whiteboard.** Choose the canvas library on the whiteboard card, after checking current documentation. Do not build a canvas from scratch.

## References used in the session

- Microsoft Loop, for a box opening directly under the line it is about: https://mobbin.com/screens/6607d312-eb0f-4e04-a5c6-a68c6d684e2b
- Grammarly and Fabric, for a document in the centre with supporting material in a side panel: https://mobbin.com/screens/b03b1f56-53d1-4c9f-b2b4-65b996d790d9 and https://mobbin.com/screens/5de13d78-1501-471b-ac65-c756a07085b6
- Fabric's whiteboard, for a clean canvas with cards, connectors and a small tool rail: https://mobbin.com/screens/160de5de-8226-45fd-9299-1cce3c4f373a
- Fabric's keyword map, for an item in the centre with labelled connections around it: https://mobbin.com/screens/ce2891c8-990e-40b4-85d8-86bc001c0f0b
- Voicenotes, for tags as small chips under a note: https://mobbin.com/screens/129a75eb-7e10-47a3-a9f5-cb65314689c6

Linear and Mural are the owner's named references for the base and the canvas. Search Mobbin for both before the shell card and the whiteboard card.

## Not designed yet

The shell, the inbox on a phone, vault import, thinking tools, sentence history, and every empty, loading and error state.
