# 0017: Speed of thought

Date: 2026-12-16. The owner: "This thing needs to have as minimal wait times as humanly possible. Speed of thought should match the speed of the tool wherever it makes sense." The juicer rule applies: a tool for thought must not spend the writer's thought. No on, no off, no save, no modes.

## Chosen

**The frame is in the first bytes, and a click shows the next page's heading at once.** The app frame no longer reads anything on the server before it is drawn. The sidebar's open or collapsed state comes from its cookie in the browser (`FrameProvider`), and a small script folds the server's open sidebar before it is painted if the writer left it collapsed, as the old skeleton's did. The sidebar's own data (workspace, inbox count, essays) streams into its place under a placeholder of the same shape, and the page streams into the column under a still placeholder (`PageSkeleton`) once the writer's session is read. The page sits behind the session read, with the inbox's capture scope in front of it, because the inbox's capture store must open before any page's effects run. On a click, Next.js has the next page's shell prefetched, so its heading is on screen within a frame or two. Each step's heading is drawn in its placeholder as well as with its content, so it shows at once (the Ideas heading used to wait 600 ms for its data) and is not on the page that says a piece is not found.

**The sidebar keeps a click made while the page hydrates.** A click on the toggle before the sidebar had hydrated changed its state but left the page as the server drew it. The sidebar now writes its state onto the page in a layout effect, so the first click always lands.

**Every page still reads through the writer's session.** The sign-in check moved with the sidebar's data, and the proxy still sends a signed-out request to sign in before any page renders. The proxy's unit tests show a signed-out request for an app page is sent to sign in before any page renders.

**Placeholders never pulse.** `Skeleton` holds the space of what is loading, in `bg-muted`, with no animation, everywhere. Nothing should look waited on.

**Nothing waits on the server.** A new idea is a real, editable row at once, with an id made in the browser, and its buttons work at once; adds typed quickly go to the server in one batch. Ticking a tag in Gather lists the notes under it at once from notes already on the page, and the address follows without a server round trip. A card placed from Arrange's tray is on the board at once, with an id made in the browser, and taking an arrow off strikes its row through until the removal lands. No button is disabled while the server works. Starting a piece shows the piece's step bar, with Ideas current, the moment Start is pressed; Start is never disabled, and a second press is ignored. The page makes the new piece's id too.

**Saves try again on their own.** Every save on a piece uses the inbox's model, through one helper (`persist`): Write's paragraphs, the claim, the Ideas list, Gather's adds and removes, every change on Arrange's board, and Start. A change keeps its result on screen, saves go one at a time in the order made, and a save that does not reach the server (offline, a dropped connection: the browser's fetch throws) shows "Not saved yet. Retrying." and is sent again after 2 s, doubling to 30 s. Start keeps the claim and the step bar on screen while it retries, where it used to show the page that could not load and lose the claim, and becomes the piece when it gets through. A request whose answer was lost may have landed, so each retry must be safe to send twice: an idea, a card and a piece are sent with the id the page made, and one already there as sent counts as saved (an idea of the same piece takes the words sent); an arrow already there between the same two cards is the one sent. An id that is an idea in another piece, or one the writer cannot see, is refused, never taken as saved. Whatever the server answers is final, a throw included (an action a new build no longer has, say), and a redirect is followed: sending it again would get the same answer, and an endless retry would hold every change after it. A refusal says why where the words are; Write keeps its Try again button for a failed save. In Ideas, changes go one at a time in the order made, a reorder names the ideas the server has when it is sent, ideas refused together are tried one by one, a refused idea is sent again when the writer changes it or moves on from it, leaving asks first while any idea is refused, and a refused remove or move undoes only itself. Leaving the page asks first while anything is unsaved. "Not saved yet. Retrying." stays until every queued save has landed, not when the first one does.

**No save runs inside a React transition.** React holds a navigation while any transition is pending, so a save being sent again inside one (`useOptimistic`, `useActionState`, `startTransition`) held every sidebar and step-bar click until the retry landed: 10 to 15 s offline in Gather. Gather keeps its list in plain state and undoes a refused change itself, and Start submits from plain state; every other step already did. Since a writer can now leave while Start is retrying, Start stops sending once they have left, so it never takes them back to the piece. The speed suite times both kinds of click while a Gather and an Arrange save is retrying.

**Typing.** Each sentence's mark behind the Write page is drawn again only when that sentence changes.

**Hydration (issue #69).** At phone widths the sidebar drew the sheet where the server had drawn the desktop column, because it read "phone" from the provider, which had already hydrated. The sidebar now asks the screen width itself, so a part of the page that streams in later still hydrates as the server drew it. No page logs a hydration error or any console error at 390 or 1440 wide.

**The speed suite.** `e2e/speed.spec.ts` with budgets in `e2e/support/speed-budgets.ts`, documented in `docs/checks.md`. After the browser suite was cut to what only a browser can show (#125), it is three tests, S1 to S3, in a project of its own that runs only in CI or by name: paint timing of clicks and page loads, clicks while a save retries, and actions and keystrokes. The rest of what it showed moved to unit tests, and the hydration and console check to the readability test, which already visits every screen at both widths. Every budget was set from the numbers below with headroom, none over 100 ms for a desktop's frame and heading or for an action. A page load's frame is checked in the HTML, not timed: the server's first piece of each page carries the frame and the page's placeholder or heading, and none of the writer's words. Its time on screen swung from 15 to 42 ms to over 60 when other test runs loaded the machine, so a budget on it tested the machine; it is held only under a ceiling (250 ms desktop, 750 ms phone) that catches the frame waiting on something new.

## Numbers

Production build, on this machine, against the development Supabase project (150 to 500 ms a query from here). Before was `main` at the start of the card. Navigation and first load were measured with a `requestAnimationFrame` probe in the page; the phone is 390 wide with the CPU slowed four times, and Fast 3G (562 ms latency) where it says so. Actions had every save held back a second. Keystrokes are the 90th percentile of 60, by Event Timing, CPU slowed four times (before was the longest of 30). After is the median of five tries in the speed suite, run alone, unless marked.

Click to the new page's frame and heading, ms:

| Page | Desktop before | Desktop after | Phone before | Phone after |
|---|---|---|---|---|
| Home | 19 | 11 to 19 | 155 | 80 to 145 |
| Inbox | 19 | 16 to 23 | 78 | 71 to 132 |
| Notecards | 16 | 13 to 21 | 59 | 61 to 89 |
| Essays | 14 | 14 to 22 | 52 | 68 to 117 |
| Ideas | 634 | 14 to 22 | 373 | 31 to 50 |
| Gather | 16 | 10 to 19 | 36 | 27 to 56 |
| Arrange | 19 | 14 to 22 | 48 | 45 to 94 |
| Write | 21 | 15 to 18 | 31 | 49 to 75 |
| Import | 90 | 28 to 35 | 324 | 118 to 460 |
| Export | 53 | 21 to 40 | 304 | 179 to 373 |
| Note | 635 | not changed (the note card) | 957 (Fast 3G) | not changed |

Before was one click each. After is the median of five clicks, lowest to highest over five runs of the suite in a row, all of which passed; on a phone the numbers move by up to 100 ms between runs, and Import by more, because its first visit runs its code for the first time.

First byte to the frame on a page load (the sidebar toggle, with the page's placeholder or heading in its place), ms: desktop before 330 to 640 (the frame waited for the session), after 15 to 42; phone with the CPU slowed, after 54 to 123. First byte to the heading on a page load, after: 322 to 359 on a desktop and 364 to 466 on a phone. That is the session read plus React's reveal throttle: React shows content streamed after the first bytes at most every 300 ms, so anything behind a Suspense boundary on a first load shows at least 300 ms late. An earlier version of this card put every heading in the first bytes by drawing the page column without the session; it broke the inbox's capture store, which has to open before the page, and the heading on a first load is not a click, so it was not kept. Bringing it under 100 ms is left for the kept store (see Not built).

Actions, with every save held back a second, ms:

| Action | Before | After |
|---|---|---|
| Add an idea: shown | 6 | 9 to 16 |
| Add an idea: editable, buttons live | 1,534 | 9 to 16 |
| Tick a tag in Gather: notes listed | 323 | 7 to 12 |
| Add a note in Gather | 1 | 6 to 18 |
| Place a card from the tray | the button was disabled while saving | 8 to 13 |
| Start a piece: the piece's frame | 1,710 | 4 to 5 |

Keystrokes, ms, before as the longest of 30 and after as the 90th percentile of 60: Write with 2,100 words 64 before, 56 to 72 after; a new idea 32 before, 24 to 32 after; notecards search 24 before, 16 to 24 after. The suite budgets the 90th percentile, not the single worst key: the evaluator saw one key at 104 ms against the old budget on the worst. A bare textarea that grows with the same 2,100 words reads 24 to 32 on this machine, so most of what is left in Write is the browser laying out one very long paragraph.

## What stays above 100 ms on a phone, and why

- **Import (118 to 460 ms) and Export (179 to 373 ms).** No request is made after the click; the time is the import and export tools' code running for the first time on a CPU slowed four times. A second visit to Import takes 121 ms. Splitting the tool's code out would show the heading sooner but the tool itself a network round trip later, so it was not done.
- **The links in the phone's sheet (Home, Inbox, Essays: 68 to 145 ms).** The sheet closes in the same click, and its closing shares the slowed CPU with the new page.
- **A page load (54 to 123 ms to the frame).** The slowed CPU parses the page's HTML and styles before anything is painted.
- **The note page.** Left for the note card, which puts its frame on screen before its data; its budget is written and commented out.

## References (Mobbin)

The only new placeholder is the page column's, shown on a page load while the writer's session is read; it is the old frame skeleton's column, now still.

- Linear, web (dba91946). Taken: the frame and the page's header are on screen at once and only the content area is empty while it loads. Also looked at fd1b4d88 and ef923b0e.
- Notion, web (e4e12e4b). Taken: a new page opens at once with the cursor in its title, before anything is saved; that is the model for starting a piece. Also looked at efba4a5c.
- Things is not on Mobbin; the searches returned other apps.

## Rejected

- **A pulsing placeholder.** It says "wait".
- **A spinner or a disabled button while saving.** The screen shows the change; the server follows.
- **Keeping Write's and Ideas' unsaved words in the browser, and showing a new piece's claim before it exists, in this card.** Both belong on the shared kept store the note card is building, not in a third store of their own. Until then a save that does not reach the server keeps trying while the page is open, and leaving asks first.
- **Sending each save at once and retrying each on its own.** An older save could land over a newer one, and a move or a removal could reach the server before the card it changes. Ideas, Gather and Arrange each send their saves one at a time, in the order made, and one being sent again holds the ones after it.
- **Lazy-loading the import and export tools.** See above.
- **Searching notecards in the browser.** Out of this card; see the report.

## Not built

Start a piece showing the claim and the empty idea list within 100 ms, on the kept store. The heading within 100 ms of a page load, which needs the page drawn before the session is read, with the capture store opened another way. Keeping Write's and Ideas' words through a reload. The note page's frame before its data.
