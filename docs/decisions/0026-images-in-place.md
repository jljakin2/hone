# 0026: Vault images show where a note embeds them

Date: 2026-12-19. The owner's words: "Assets should be shown in place otherwise what is the point?" Images only; video is the next card.

## Chosen
- **A CodeMirror state field beside the live preview** (`src/lib/editor/embeds.ts`), on for a note's body and a capture, off in the Write step and on cards. It finds `![[a.png]]`, `![[a.png|300]]` and `![words](a%20b.png)` or `(<a b.png>)` outside code, in the parsed text, in about 1 ms for 500,000 characters. Remote `https://` images and anything that is not an image stay as text.
- **The image is a block under the embed's line**, attached to the start of the next line: CodeMirror 6.44 drops the line break after a line that ends in a block widget when it reads back a key typed on it. Off the line its text is hidden; on the line it shows and the image stays put, so nothing moves. The text is never changed: one Backspace or Delete beside it takes only the line break, and undo puts it back. `|300` sets the width. The note page signs a note's embeds with the note and hands them to the editor before it is made, so every image and "not in Hone" line is drawn from its first paint, its stored width and height keeping its room; `max-width: 100%` keeps it inside the words on a phone. A file Hone lacks reads quietly "x.png isn’t in Hone".
- **Found as Obsidian finds it.** `resolveEmbeds` takes the note's vault path (none for a capture: from the top) and its targets, reads `vault_files` by file name as the signed-in writer, picks beside the note, then from the top, then the shortest path ending in it (`resolver`, generalised from notes), and signs those rows only. New ones are looked up 400 ms after typing, and one said missing once more as the editor opens; addresses renewed after 50 minutes. The widget compares file ids, so a renewed address does not reload the image.

## References (Mobbin)
Fibery (3411921f), media at the text's width in the flow; ClickUp Doc (2d3fa052), no frame or caption chrome; Craft (b6a8ed81), in the reading column, not its decorative backgrounds; Bonsai (9b541379), an image starting at the text's edge at its own size; Fabric (8d7e2c00), a file not shown named in one muted line. Not taken: Grammarly's and Bonsai's resize handles and alignment bars.

## Rejected
- **Replacing the line with the image**, which would jump a line each time the cursor reached it. **A view plugin**: CodeMirror takes block widgets only from a state field.
