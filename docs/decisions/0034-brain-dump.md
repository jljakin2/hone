# 0034 Brain dump on an essay

Chosen: one plain `brain_dump` text column on `pieces` (default empty, at most 100,000 characters, like a note's body), with a column grant for update; the pieces policies already limit reading and changing it to members of the workspace. A "Brain dump" button in the essay's pinned header, beside Mark done, opens a right-side Sheet with one tall text area, on all four steps.

Saved like a paragraph: a moment after typing stops, on leaving the field, on closing the panel and before back or forward by key (`saveBeforeLeaving`), sent again on its own when offline (`persist`), and closing the page asks first until it lands. The text is kept exactly as typed: nothing trimmed, nothing revalidated.

Rejected: an inline collapsible area on Ideas plus a separate panel on the other steps. The header stays mounted across the steps, so one panel there keeps one copy of the words; two copies could show stale text after a step change.

Rejected: any assistant use of the text (summary, ideas made from it). The one product rule. It is not part of the vault: pieces are not exported.

References (Mobbin, searched by the coordinator): Microsoft Copilot Pages and Searchable, a panel that opens beside the document without leaving it; took that layout only, not their chat content. Grammarly's right rail of suggestions: not taken.
