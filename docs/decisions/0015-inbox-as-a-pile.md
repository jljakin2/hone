# 0015: The inbox as a pile

Date: 2026-12-16. Sent back by the owner after his look at the live app: the inbox was a one-line "Jot a note" field with an "Add to inbox" button. The inbox is the least linear place in Hone, where feelings and half-thoughts land before anything is put in order, and it has to take any form of idea with no friction. He added two principles while this was built: the juicer with no on or off switch (you put something in and it works; when you stop, it stops), and that nothing should make the writer wait.

## Chosen

**No on, no off, no save.** Landing on Inbox, pressing N on any page, or New note puts the cursor in a large, growing, multi-line space at the top. Typing puts it in the pile. Saves follow 300 ms after the last key and run one after another per capture. Until a save lands, the words are also kept in the browser (`hone:capture:<user>:<workspace>:<id>` in localStorage) and put back when the inbox opens, so a reload or leaving the page loses nothing. A picked, pasted or dropped image is kept the same way, in IndexedDB, until its upload and its record have both landed; the inbox sends what is left again when it opens, to the file name chosen when it was picked, so a file already sent is recorded rather than sent twice and a record already made is given back rather than made twice. A file that cannot be recorded is taken back out, and a card left with nothing in it once its only image fails goes. Only the signed-in writer's own words and images are put back, and signing out forgets everyone's and stops every save still waiting, so nothing typed by one writer reaches another on a shared browser. Every save, hold and image record names the writer it was typed by, and the server refuses it if someone else is signed in by then. Signing out first calls off every upload in flight and takes back its file and any capture left empty, while still signed in, for at most a second; then the session ends through `POST /sign-out` and the page loads afresh. Sign-out is a route rather than a server action because server actions run one at a time, so a held save would hold sign-out behind it. N pressed while a page is still loading is caught by a small script in the page's head and acted on once the page is ready. Clicking away, Escape or leaving ends a capture; typing again starts the next. There is no Add or Save button, no mode and no choice at capture time. `/notes/new` goes to the inbox, and the Notecards "New note" button is gone.

**Nothing waits on the server.** Settling a card, emptying it, undo and filing all change the screen in the same frame, and the server follows behind. A failed save keeps the words, shows "Not saved yet. Retrying." on that card, and retries on its own, from 2 s doubling to 30 s. A save trying again cannot fix (over 100,000 characters, or a different writer signed in) stops, keeps the words in the browser and says why on the card, for example "Too long to keep as one note. Split it." An upload that fails for a reason other than a refusal is tried twice more, after 0.5 s and 1.5 s. A failed filing puts the card back and says so. An image shows at once from the writer's own file, before it is resized or uploaded. A link shows its address at once, with two lines kept for the title so nothing moves when the preview arrives. The empty space sits outside the pile's Suspense boundary: it is on the page before the pile streams in, and the pile's placeholder does not pulse. Ids are made in the browser when first needed, so the empty space can be in the prerendered page. `e2e/inbox.spec.ts` holds every action back a second and requires the card, a pasted image and filing to show within 100 ms.

**Any form of idea.** Words, pasted links and images can all sit in one capture. A paste or a dropped image with no capture open becomes a card of its own. A dropped image on a card joins that card. On a phone, the capture sits at the bottom under the thumb, with a photo button that opens the camera or the library, and it stays above the keyboard. After a photo is picked, or the picker is closed, the cursor goes back into the capture's words.

**A loose wall, not rows.** The pile is cards in two columns (three on a wide screen), newest at the top left, read across then down. Each card keeps its own height (a CSS grid of 4 px rows, each card spanning as many rows as it is tall). A card's column is chosen once, the shortest when it first appears, and kept while the number of columns stays the same, so picking a card up and its growing does not reshuffle the wall. A card shows a title only if the writer gave one, and never a kind. A card holding only a link or only images keeps its words field out of sight until it is picked up.

**Filing is one action.** Picking up a card (focusing it) shows a title field and five kind buttons. Pick a kind and it is filed. "Filed to Notes" shows in a line whose room is always kept, so the pile does not move, and the sidebar's Inbox count follows the pile on the screen at once while the inbox is open. The title is the writer's own first line unless they type another; Hone writes nothing. A capture with no words asks for a title there, with no dialog; Enter in the title then files it with the kind already picked, or moves to the kinds if none was. Deleting is emptying a card's words, with a six-second undo and no question.

**Data.** `notes.title` may be empty while a note is in the inbox; the check requires a title once it is filed. `note_images` records each image (type, size, stored width and height) against its note and workspace. `link_previews` keeps one title and site name per address per workspace. Images go in a private `note-images` bucket under `<workspace>/<note>/`, with policies by workspace membership, and are shown through one-hour signed addresses that renew themselves when one has run out. Every table has row-level security, and `e2e/inbox-rls.spec.ts` shows a second account cannot see, open, list, sign, upload, change or delete any of it.

**Images.** Only `image/*`; jpeg, png, webp, gif and avif are stored as they are. Anything else the browser can read (an iPhone's HEIC) is redrawn as WebP. A photo over 2048 px on its long edge or over 2 MB is brought down in the browser first. The bucket refuses anything over 10 MB.

**Link previews are read on the server, and guarded.** Only http and https on ports 80 and 443, no credentials in the address. Every address a host name resolves to is checked at connect time, so DNS rebinding cannot slip past: private, loopback, link-local, carrier-grade NAT, multicast, reserved and documentation ranges are refused, IPv4-mapped IPv6 included. At most 3 redirects, each checked again. 4 seconds overall, the first 256 KB, `text/html` only. Only `og:title` or `<title>` and `og:site_name` or the host name are kept; nothing is summarised. A failed read is stored with no title and never blocks the capture. Hone names itself to the sites it reads as `Hone/<version> (+https://github.com/jljakin2/hone; link previews)`, as Wikipedia's policy for automated clients asks, with no personal contact in it.

**Export.** Images go in an `attachments/` folder in the zip, named by their own ids, and each is embedded at the end of its note as `![[file]]`. A capture with no title goes out under its first line. Import does not bring images back yet.

## References (Mobbin)

- mymind, web (e2838c7d, fcb540d2, ec9c3cde). Taken: a wall of mixed cards (words, links, images) with no folders, and the capture space at the top of the same page. Not taken: tags and AI summaries on cards; the writer's own words are the only text.
- mymind, iOS (ff36cc00). Taken: capture at the bottom of a phone screen with the pile above it.
- Voicenotes (7f11d8a2). Taken: one large field that is ready on arrival, with no form around it.
- Fabric (c41328e5). Taken: link cards that show the site and page title. Not taken: the sidebar of spaces.
- Craft (1b61223b). Taken: a quiet card that grows with its content.
- Linear Mobile (bf1297a0). Taken: the composer pinned above the keyboard.
- Evernote Scratch Pad (d9c0cb9a). Taken: a scratch space with no title or save step.
- ChatGPT Library (0b49d5a9). Taken: a masonry grid of mixed media read left to right. Not taken: the filter chips.
- Are.na, Drafts, Apple Notes, Mem and Capacities were searched for; Mobbin had no screens of them.

## Rejected

- **A Save or Add button, or Enter to add.** That is a switch, against the juicer rule.
- **Choosing a kind or a title at capture time.** Structure comes when the writer files, not while they catch the thought.
- **A confirm before deleting.** Emptying a card with an undo is quicker and asks nothing.
- **Hone naming a capture.** The first line is the writer's own; anything else would be Hone writing.
- **Uploading images to a public bucket.** Captures are private, so images are too.
- **A spinner on uploads or previews.** The image and the address show at once, and the rest fills in.
- **Letting sign-out wait for uploads to finish.** A slow upload would hold the writer at the door; it is called off instead.
- **Keeping a writer's unsaved words through signing out.** On a shared browser they would be put back for whoever signed in next; words not yet saved when the writer signs out on purpose are dropped.

## Not built

Importing images back from a vault. Retrying a failed link preview. Search does not find captures with no title.
