# Hone: product context

The owner's decisions, recorded 2026-12-09 to 2026-12-11. Agents read this, and keep it current: when the owner decides something in a session, the agent writes it here in the same pull request as the work. What each screen holds is in `docs/design.md`.

## Why it exists

The ambition is to help people fight back against brain rot. The invitation is "join the rebellion".

Thinking is getting rarer because AI makes it easy not to. People who keep the ability to think and learn will be far ahead. Hone is for them: a place to collect what you learn and turn it into finished writing, one step at a time, with an assistant that makes the writer better and never does the writing.

The first user is the owner. He keeps a notes vault and writes short pieces from it. Collecting works. Writing breaks down: sharpening what the piece is about, seeing how the other notes fit, and moving one idea at a time from structure to sentences.

## How the assistant behaves

The owner's words: "Jarvis would absolutely tell Tony an interesting idea it had so Tony could do better work. But Tony would never ask Jarvis to think for him."

- **It may offer.** It can surface the writer's own notes as possible connections, unprompted, and ask questions. Every suggestion is marked as coming from Hone and can be added or dismissed.
- **It never does the thinking.** It does not write the claim, the outline or a sentence, and it does not rewrite one. It never adds a note to a piece or links two notes by itself.
- **A model may pick, not write** (decided 2026-12-26). To find the connection the writer would not have found, a model chooses among their own notes. It is reached through Vercel's AI library, so Hone is not tied to one model.

A test must fail if the assistant ever returns prose for the writer to keep. That test exists before the first assistant feature does.

## Collecting

- **Three things, as the owner keeps them.** Hone is opinionated about how he works (decided 2026-12-23).
  - **Sources.** A book, article, course, podcast or video. A source's page lists the primitives taken from it.
  - **Primitives.** The lowest-level container of an idea that came from a source: an idea, question, quote, story or experiment. A primitive has a title, a body, its source and tags. The kind exists so it can be found later; it is not a stage. Finer grouping inside a kind is done with tags, not folders. Older text and code call these notes.
  - **Atomic essays.** The owner's own thinking, pieced together from primitives and his own thoughts, each about the size of one index card.
- **Inbox.** The quick dump for when the writer is out and hears or thinks of something.
- **Tags.** The writer picks from the tags they already have, and can add new ones. Tags are one searchable list, and picking one shows what it is on beside the list, without leaving it. A tag is never a note and never a node in the graph.
- **Lists are tables** (decided 2026-12-28). A list of sources, primitives, essays or captures is a real table. Cleaning up is done in it: several rows selected at once, and a right-click menu wherever one would be expected. Primitives can also be seen as cards with their words, to compare a source's or a tag's ideas side by side.
- **Links.** A link is a link. There are no link types. An atomic essay is tagged and linked as a primitive is, and either one's page opens with its local graph, the tags and what it is linked to (decided 2026-12-28).
- **Tying a note back.** The point of a new note is to connect it to as many relevant notes as possible, including ones that cut against it. The writer's order is: think of connections from memory, then look under tags, then walk the graph. Suggestions from Hone are available alongside; nothing is locked.
- **Stepping stones.** The graph is local: the current note or piece in the middle and its linked notes two steps out, with readable labels. Picking two notes starts a piece from them. 
- **The whole graph.** Essential (decided 2026-12-23; the earlier "no whole graph" was a mistake). Sources, primitives and atomic essays all appear in it. It is Obsidian's graph view, which the owner uses daily and prefers to every design invented for Hone (decided 2026-12-24), with its complaints answered and nothing else changed (its colours can be set in Settings, decided 2026-12-28): a live cloud of small dots and thin lines that can be dragged and settles; it opens where it was left; primitives, sources and atomic essays differ by shape as well as colour and size; tags are never nodes; titles never overlap. What is drawn depends on the zoom the way it does on Google Maps: all the way out there are only the dots and the lines between things do not matter and are not drawn; a step in, the lines between the well-linked items appear; further in, all of them; closest, every link, where they matter most. Lines are never all one weight. The owner uses the graph for three things, and it is judged by them: (1) seeing where his thinking is weighted, by research and by notes overall; (2) following one idea through the maze, to its source and to what connects along the way; (3) seeing possible connections for an atomic essay, which he does by keeping the graph two levels deep around an item. So a picked item shows its links to a chosen depth (one, two or three steps; two by default), as Obsidian allows. Before designing anything the owner already uses elsewhere, start from that thing. The graph has no fixed hierarchy (decided 2026-12-30): whatever is picked is what the rest is arranged around, with what it came from below and what was made from it above.

## Home

Home is the page Hone opens on, and it exists to motivate (decided 2026-12-26). It shows a year of activity by the day a primitive was written, the writer's numbers for the week, the month and the year, what they wrote on this day in earlier years, and a few primitives at random. An import never counts as a day's work.

## Writing an atomic essay

What the writer makes in Hone is an atomic essay (decided 2026-12-23): the Essays section is rescoped to them. Rewriting sentences is still the main honing. The aim is to get atomic essays out often.

Four steps, and the writer can move between them freely.

1. **Ideas.** A first guess at what the piece says, then loose ideas in any order. Notes can be opened here too, in case one sparked the piece.
2. **Gather.** Pick anything from the notes that could be useful: by tag, by note, by walking the stones. Suggestions from Hone appear here, separate from what the writer found.
3. **Arrange.** A free whiteboard. Ideas and gathered notes are cards the writer drags around. Order comes from arrows drawn between cards, as a flow or a tree.
4. **Write.** A free page. The writer types normally; putting the cursor in a sentence opens a second try under it, and they keep whichever is better. Each sentence keeps its history.

## Decisions that shape the code

- **Standalone app.** Web first, desktop soon after. Not a plugin for another notes tool.
- **The app's database is the source of truth.** The cloud is not only for sync. A vault is imported, not linked live.
- **Notes are never trapped.** A note's body is stored as plain Markdown text, with tags and links in the form an Obsidian vault uses. Anything imported from a vault can be exported back as a folder of Markdown with nothing lost, and a test proves that round trip.
- **The live folder comes with desktop.** The desktop version adds a two-way link between a workspace and a folder on disk. It is not attempted in the browser.
- **Workspaces from day one.** Every note and piece belongs to a workspace, even while a workspace has one member. Others will join workspaces later.
- **One path for now.** The writing path is built directly. Other paths are not abstracted for in advance.
- **Open source.** The repository is public under the MIT licence.

## Build order

1. The baseline: app, checks, CI.
2. The app shell.
3. Sign-in and a workspace.
4. Notes, tags, links and stepping stones.
5. Vault import, then Markdown export. The owner needs his existing notes in here to use it, and needs to be able to take them back out.
6. The four steps of a piece.
7. Suggestions from Hone.
8. Thinking tools.
9. A second path for product discovery, ending in a decision memo.
10. Shared workspaces and realtime.

Later, not placed: citations, reviewer feedback, the desktop live folder, mobile.

## Look and feel

- **The base is crisp, like Linear.** Sharp and simple on the surface, with a lot of information and data behind it. This is the foundation of every screen.
- **Whiteboards and the graph feel like Mural.** Where the writer is being messy and figuring things out, the surface is a canvas.
- **Colour, when more is added, is terracotta.** Warm, muted clay, used sparingly as an accent on the crisp base, never as a wash across a screen.
- **The garden has started, small.** Watercolour plants, the hope being that the tools help grow a mind garden. A plant is subtle and additive, and stands for what the writer is doing, which is tending their garden: it goes only where they tend their notes, never on a screen that already has its own pattern, such as Home and its year. The first are on empty and cleared lists, and beside a note's links (decision 0066).
- **Two accents come later.** A sketch feel, and a journal written by hand. The owner's view is that the best thinking is done on paper. Neither is applied until the base is in.
- **A reference he loves:** https://untools.co/six-thinking-hats/, for its design and for how the site collects tools that help people think.
- **The bar:** it must not look like a vibe-coded app. Every design option is judged against the best shipped products, using Mobbin, before the owner sees it.

## Thinking tools

Hone will carry a collection of thinking tools, in the spirit of the reference above. The likely home is the whiteboard: tools the writer pulls onto the board while getting messy. This is undecided.

A thinking tool is a structure the writer fills in. The assistant never fills it in for them.

## Naming

The product is Hone. What a writer makes is an atomic essay. Older code and docs call it a "piece". What a writer collects is a primitive; older code and docs call it a note.

Home and Inbox stand together at the top of the sidebar, and under them two named groups (decided 2026-12-23, changed 2026-12-28). Library is what the writer collects and makes: Sources, Primitives and Atomic Essays. Views are ways of looking at it: Tags, the graph and Not linked yet.
