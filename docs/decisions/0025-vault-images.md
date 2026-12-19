# 0025: Vault images come in as their own bytes

Date: 2026-12-19. The owner's request: "My vault gets in otherwise I won't use it for real. We need to handle the asset problem." This card stores the images and gives them back; showing them in place in a note is the next card, video the one after.

## Chosen

- **A table and a bucket of their own.** `vault_files` (path in the vault, lower-case file name, storage path, kind, size, and width and height where the browser could read them) and a private `vault-files` bucket, 20 MB a file, JPEG, PNG, WebP, GIF and AVIF. Members read, add and delete; nothing is ever changed. `note_images` is untouched.
- **Kept at `<workspace>/<sha-256 of the lower-case vault path>.<ext>`.** A fixed path, so Try again finds a file it already sent (409) and records it. Paths are unique per workspace ignoring case, as most computers treat them; a second file whose path differs only in case is listed, not brought in. A path already here is left alone, as notes are.
- **Original bytes, kind read from the bytes.** No redraw, no shrinking, so the export writes the same file back. A file whose bytes are not one of the five kinds is listed as unreadable. HEIC, TIFF, BMP, SVG, PDF, audio and video are listed by name with why.
- **Sent four at a time, recorded after each four.** Progress reads "Files 34 of 120, 12.3 MB of 80.1 MB" with one thin bar in the existing page (no modal, decision 0006), and the browser asks before the page is left. A failure stops for Try again rather than skip a file; only a file Storage turns away for size or kind is skipped. Judged against Mobbin: AWS S3's upload status (totals by count and size, failures kept in view; not its table), PandaDoc's "Imported 0 of 4 files" (the count line, keep this open), Aboard (one thin bar).
- **The export writes each image to its own vault path.** One it cannot sign or fetch is listed under "Left out of the download"; the rest go out.

## Rejected

- **Reusing `note_images`.** Its rows belong to a note; a vault image may be embedded by many notes or none. **Rewriting embeds to point at Hone.** The card forbids it; the text stays as the vault wrote it.
