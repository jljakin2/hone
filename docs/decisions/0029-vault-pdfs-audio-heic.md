# 0029: Vault PDFs, audio and HEIC photos come in and show in place

Date: 2026-12-20. The owner's words: "if i'm actually going to use this tool, i need the assets that are used inside the notes to actually exist and work."

## Chosen
- **The image and video path, widened again.** PDFs and audio (MP3, M4A, WAV, Ogg, Opus, FLAC, AAC) up to 50 MB, HEIC and HEIF up to 20 MB like other images, as their original bytes in `vault_files` and the `vault-files` bucket; the kind read from the bytes, the family from the name. A new migration widens the kinds, the size check and the bucket. The export writes each original back to its own path. A `.DS_Store` is no longer listed as left out.
- **A HEIC photo gets a JPEG copy, made in the browser at import** with `heic-to` (libheif 1.23, kept up to date; loaded only when a vault has a HEIC photo), kept at the original's storage path plus `.jpg` and recorded in `preview_path`, which the table holds to exactly that. Notes show the copy; the export never sees it. One the browser cannot draw still comes in, and the note says quietly that it can't be shown.
- **A PDF is a line under the embed's line** with its name, which opens it, and its size; on a computer its pages sit under that at the text's width in the browser's own viewer (an iframe of the signed address). On a phone, whose browser cannot draw a PDF in a page, the line is all, and the name opens it.
- **Audio is one row**: the browser's own `<audio controls>`, the file's name beside it. A renewed address is swapped in as a video's is.

## References (Mobbin)
Evernote, PDF in a note (e2ed9b80): name and size line, pages under it at the text's width, no heavy frame. Craft, file card (d8b2863b): name and size row, used on a phone. Descript (e10d057f) and Evernote (206b8d8f) audio: one quiet row in the flow with the file's name. Not taken: Patreon's waveform, Dovetail's custom transport.

## Rejected
- **pdf.js or a custom player**: the browsers' own viewer and controls draw from the signed address. **heic2any**: its libheif is from 2020 and no longer kept up. **Converting HEIC on export**: the vault gets its own bytes back.
