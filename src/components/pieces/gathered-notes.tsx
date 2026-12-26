/** The gather step, with these tags ticked. */
export function gatherHref(pieceId: string, tagIds: string[]) {
  const query = new URLSearchParams(tagIds.map((id) => ["tag", id]));
  return `/pieces/${pieceId}/gather${tagIds.length ? `?${query}` : ""}`;
}

/**
 * A note opened from a piece carries the piece, so the note screen can lead
 * back. Opened from Gather, it also carries the ticked tags, to come back to.
 */
export function noteFromPiece(noteId: string, pieceId: string, gatherTags?: string[]) {
  const query = new URLSearchParams({ piece: pieceId });
  if (gatherTags) {
    query.set("step", "gather");
    for (const id of gatherTags) query.append("tag", id);
  }
  return `/notes/${noteId}?${query}`;
}
