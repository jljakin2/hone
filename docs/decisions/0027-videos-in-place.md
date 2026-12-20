# 0027: Vault videos come in and play in place

Date: 2026-12-19. The owner's words: "Assets should be shown in place otherwise what is the point?" "I don't have many videos."

## Chosen
- **The image path, widened.** MP4, WebM and MOV go to `vault_files` and the `vault-files` bucket as their original bytes, up to 50 MB each (the Free plan's most a file); images stay at 20 MB, checked by the app and the table. A new migration widens the kinds, the size check and the bucket. The kind is read from the bytes and must be the family the name says. Counted in the preview, the progress and the export with images; one over 50 MB is listed by name with why. The export writes each back to its own path.
- **The plain upload.** It sends 50 MB in one request; resumable upload (tus) is not added.
- **A video widget beside the image one**, under the embed's line: the browser's own controls, `playsinline`, `preload="metadata"`, its room held at its own ratio or 16:9. A press on it plays it and leaves the cursor where it was; the embed text is never changed.
- **A renewed address is swapped into the same element**, where it was in the video: at once when paused, at the next pause or failed read when playing. So a video paused past its hour still plays.

## References (Mobbin)
Fibery (3411921f): an image and a video inline between paragraphs, media at the text's width in the flow, the browser's own controls, no frame. Taken as is.

## Rejected
- **A custom player or poster frame**: more to build, and the browser's controls are what a writer knows. **tus-js-client**: a dependency the 50 MB limit does not need.
