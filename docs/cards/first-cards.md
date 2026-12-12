# First cards

Setup is not cards. The baseline (app, checks, CI) is built once from `docs/baseline-brief.md`. Cards start here, at the first things the owner can use and judge. They follow the build order in `docs/product.md` and the screens in `docs/design.md`.

Paste these into Linear as Draft, edit them into what you mean, and move the ones you approve to Open. They are a starting draft, not decisions.

---

## 1. The app shell

Why: every screen sits inside one frame, and it has to stay sharp and simple as the product fills up.
Done when:
  - [ ] two shell options are rendered as real pages in the app, each holding the same sample: a list of notes and one open note
  - [ ] each option shows where the workspace, the main sections, search and a new note live, and how it would hold a second workspace member later
  - [ ] each option sits beside the Mobbin references it was judged against, Linear among them, with one line on what was taken from each
  - [ ] each option is shown at desktop and phone width
Not in this card: sign-in, real data, the whiteboard, any garden or sketch accent.
Proof: the two pages running in the app, with screenshots at both widths; the list of references.
Blocked by: nothing.

## 2. A preview link for every pull request

Why: the owner reviews by using the app, including from a phone.
Done when:
  - [ ] every pull request gets its own preview address, posted on the pull request
  - [ ] previews use a development database, never production
  - [ ] the preview opens on a phone after one sign-in to the host
Not in this card: a production deployment, a custom domain, per-branch databases.
Proof: the preview link on this card's own pull request.
Blocked by: nothing. Owner first: create the hosting and Supabase projects and add their keys as secrets.

## 3. Sign in and get a workspace

Why: everything a writer makes has to belong to someone from the first row.
Done when:
  - [ ] a person can sign up, sign in and sign out
  - [ ] a new person gets one workspace with themselves as its only member
  - [ ] a signed-out visitor who opens any app page is sent to sign-in
Not in this card: inviting others, more than one workspace, profile settings.
Proof: a browser test of sign-up through sign-out; a test that a second user cannot read the first user's workspace.
Blocked by: 1, 2.

## 4. Notes, kinds and tags

Why: collecting is the half of the product that already works for the owner, so it comes first.
Done when:
  - [ ] a writer can create, edit and delete a note with a title, a body, an optional source and a kind
  - [ ] the body is stored as plain Markdown text
  - [ ] a new note made in a hurry lands in the inbox
  - [ ] a writer can add and remove tags on a note by picking from their existing tags, and can create a new tag
  - [ ] notes can be listed by kind, by tag and by text search
  - [ ] a second user never sees the first user's notes or tags
Not in this card: links between notes, the graph, vault import.
Proof: browser tests for each line; the second-user test.
Blocked by: 3.

## 5. Links and stepping stones

Why: tying a note back to others is what makes the collection useful.
Done when:
  - [ ] a writer can link a note to another and remove the link, from either note
  - [ ] the note screen shows "Tie it back" with a field for what the note reminds them of, and the notes linked so far
  - [ ] the right side shows stepping stones: this note, its linked notes, and their links one step further, with titles on the nearer stones
  - [ ] clicking a stone opens that note
Not in this card: suggestions from Hone, starting a piece from two stones, any view of the whole graph.
Proof: browser tests for linking and for the stones; one screenshot.
Blocked by: 4.

## 6. Bring in a vault

Why: the owner needs his existing notes in here before he can use it for real.
Done when:
  - [ ] a writer can upload a folder of Markdown notes and see how many notes, tags and links will be created before confirming
  - [ ] after import, each file is a note, its tags are tags, and its links to other files are links
  - [ ] a note whose link points at a file that was not uploaded is listed for the writer, not dropped silently
  - [ ] importing the same folder twice does not create duplicates
Not in this card: a live link to a folder, export, attachments other than images.
Proof: a browser test with a small sample vault checked into the tests; counts before and after.
Blocked by: 5.

## 7. Start a piece: ideas

Why: the first place writing breaks down is not knowing what the piece says.
Done when:
  - [ ] a writer can start a piece with a first guess at its claim and a list of loose ideas
  - [ ] the claim stays pinned on every step and can be changed at any time
  - [ ] a piece can also be started from two picked stepping stones, which arrive as gathered notes
  - [ ] notes can be opened from this step
Not in this card: gather, the whiteboard, writing, suggestions.
Proof: browser tests for each line.
Blocked by: 5.

## 8. Gather

Why: a piece is built from what the writer has already collected.
Done when:
  - [ ] a writer can tick tags and see the notes under them, and add any note to the piece
  - [ ] stepping stones show around what has been added
  - [ ] the step shows what has been gathered so far, and a note can be removed
Not in this card: suggestions from Hone, the whiteboard.
Proof: browser tests for add and remove; one screenshot.
Blocked by: 7.

## 9. Arrange on a whiteboard

Why: structure should come from shuffling ideas around, not from filling in a form.
Done when:
  - [ ] ideas and gathered notes appear as cards on a free board and can be dragged anywhere
  - [ ] the two kinds of card can be told apart without relying on colour
  - [ ] a writer can draw an arrow from one card to another and remove it
  - [ ] the order of the piece is read from the arrows, and the step shows that order as a list the writer can check
  - [ ] cards not placed wait in a tray
Not in this card: free drawing, thinking tools, more than one board per piece.
Proof: browser tests for drag, arrow and the resulting order; one screenshot; the canvas library chosen and why.
Blocked by: 8.

## 10. Write, with a second try at any sentence

Why: the method's core move is writing a sentence again and keeping the better one.
Done when:
  - [ ] the points appear in the order set on the board, with the cards for the current point beside the page
  - [ ] a writer can type a paragraph freely under each point
  - [ ] putting the cursor in a sentence and asking for a second try opens a box directly under it
  - [ ] choosing one version keeps the other in that sentence's history, and an earlier version can be brought back
  - [ ] when the app splits a sentence wrongly, the writer can fix the split
Not in this card: any assistant help, export, reordering after writing.
Proof: browser tests for each line.
Blocked by: 9.

## 11. Take a vault back out

Why: the owner's notes must never be trapped in here. Open this one right after card 6.
Done when:
  - [ ] a writer can export a workspace's notes as a folder of Markdown files
  - [ ] tags and links are written in the form an Obsidian vault uses
  - [ ] importing a vault and exporting it again gives back the same notes, tags and links, with any difference listed for the writer
Not in this card: a live link to a folder, exporting pieces or whiteboards.
Proof: a test that imports the sample vault from card 6, exports it, and compares the two.
Blocked by: 6.

---

## Next, not yet written as cards

- The test that fails if the assistant returns prose for the writer to keep. It lands before the first assistant feature.
- Suggestions from Hone on the gather step and the note screen.
- Thinking tools on the whiteboard.
- The accents: garden, sketch, handwriting.
- The two-way live folder, when desktop exists.
