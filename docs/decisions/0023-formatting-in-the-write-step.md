# 0023: Formatting shows as you type in the write step

Date: 2026-12-18. The owner's request: "why are there no formatting options for the text anywhere?" and "Like obsidian or notion". Decision 0022 gave a note's body and the inbox capture a live Markdown field and left the essay's Write step out. This finishes "anywhere" for the essay.

Storage is unchanged: a paragraph is still its sentences, each with its tries, and its text is still the chosen tries joined with the spaces typed. What is stored is the Markdown as typed, so every essay written before opens as it was.

## Chosen

**Each paragraph is the note's Markdown field.** `ParagraphEditor` draws `MarkdownField` (decision 0022's) in place of its own textarea: the same live preview, marks back under the cursor, selection toolbar, keys (Cmd or Ctrl+B, I, K, Cmd+Option+2, Cmd+Shift+8 and 9) and slash list, at the same sizes (a 36px bar of 28px buttons and a 224px list of 32px rows on a computer, 44px to a finger and a bar on the keyboard on a phone). It keeps the textarea's box: the same border, radius, padding, focus ring and 6rem least height. Nothing new on screen has a size of its own.

**The paragraph model stays as it is.** A paragraph belongs to one idea or note; Enter is a line break inside it, as it was, and carries a list or a quote on, as in a note. Nothing splits or joins paragraphs, so there was no Enter or Backspace behaviour to reconcile. Every format the note has works inside a paragraph, headings included: the point's own heading is the section, and a heading typed under it is a subheading inside that point's words. It is drawn under the point's heading, never over it: `text-xs`, medium weight, muted, with `--spacing(3)` above it unless it opens the paragraph, where a note's heading is 1.25 to 1.5 times the body. That follows Tana's document (4d9dbade), whose headings inside a section sit at the body's rank with room above rather than at a larger size. That is how Bonsai, Jasper and Grammarly's documents read (a section heading, then paragraphs and lists under it), and it is Notion's and Craft's text block, which holds inline marks and turns into a heading, list or quote on its own line. Turning each line into a paragraph of its own was rejected: a paragraph is tied to its card, and its sentences' tries live in it.

**Sentences still mark.** The sentence the cursor is in and the dotted line under one with more than one try are drawn as the editor's own decorations, over the formatted words, from the same ranges as before. Until the editor has loaded they are the layer behind the textarea, as before. Cmd or Ctrl+Enter still opens the tries, the tries box still opens under the sentence, and closing it puts the cursor back after the sentence in the editor. With the box open, only the sentence being tried shows its marks; the words around it stay formatted, drawn from the same parse the editor uses. The list of points puts the cursor in the editor as it did in the textarea.

**A sentence ends after the marks that close it.** `Intl.Segmenter` ends "This is **important.**" after the full stop, leaving "**" to start the next sentence; a try at either would break the bold. A sentence now runs on over closing `*`, `_`, `~` and backtick marks, and the spaces after them, when they follow it directly. A mark at the start of a line, a list's star, stays with its line. A paragraph stored before this card keeps its old cut until the writer works in it: opening the page changes no row, and the first edit or the first opening of its tries moves stray closing marks back to the sentence they close (`recut`), keeping every id and try, so a try at such a sentence comes out well formed.

**Many paragraphs do not stall the page.** A page can hold forty paragraphs. Each starts as the textarea, as before. With `oneOfMany`, a paragraph takes the editor only when it is within a screen of the window, one per idle moment, never within 300 ms of a scroll, wheel, touch move or key; the one with the cursor takes it at once. A paragraph far down the page stays the textarea until the writer scrolls near it. No key is lost in the swap: the textarea's words, selection and focus carry over, and a swap waits while a key is composing or a pointer is down, as decision 0022 set out.

**A key costs the same however many paragraphs there are.** Each editor's update reaches only its own field: the toolbar and slash list draw again only when focus, a selection or the slash changes, and the page's marks are sent again only when they differ from those drawn. On a page of many fields the page hears of typing once the key is painted, the keys of one frame together, and at once when the writer leaves the field, so the sentence marks and the save follow the paint instead of holding it up.

**The toolbar keeps clear of what covers the words.** On a computer it stays below the essay's pinned claim header, and hides while the whole selection is under it. On a phone the bar over the keyboard counts as covering the words' foot, so the editor brings the selection out from under it as it shows; the header counts as covering their top. A note has no pinned header; the field reads one from `data-pinned-header`, which only the piece's header sets.

**Saving is unchanged.** Typing saves after a pause and on leaving the paragraph; the lost-answer retry, the stale-page refusal and the leave-page warning are the same code. The Write step has no kept copy in the browser (decision 0017 left it for later), so none was kept here.

## Fields left plain

The claim, the tries box's new try, the new-piece form and the ideas list stay plain. `docs/product.md` makes each a short single thought: the claim is "a first guess at what the piece says", ideas are "loose ideas", one line each in `docs/design.md`, and a try is another go at one sentence. A heading or a list has no place in any of them. A try can still hold the inline Markdown the writer types; it reads formatted once chosen into the paragraph.

## Numbers

Measured after fix round 1 with a throwaway Playwright script (not committed) against the production build and the throwaway Supabase: a piece of forty points, a three-sentence Markdown paragraph under each, Chrome's CPU slowed four times through the DevTools protocol. Keystroke: 60 keys typed 100 ms apart at the end of the 20th paragraph, each timed from keydown to a task after the next frame (`requestAnimationFrame`, then `setTimeout`). Scrolling: the page loaded and wheeled up and down for 5 s, counting frames over 50 ms. Before is `formatting-as-you-type` (2fcf5ee), measured the same day the same way.

| 40 paragraphs, CPU 4x | Before | First round | After |
|---|---|---|---|
| Keystroke in the 20th, median / 90th percentile | 32 to 33 / 42 to 43 ms | 49 / 66 ms | 32 to 39 / 46 to 55 ms |
| Keystroke, CPU not slowed | 7 to 8 / 11 to 12 ms | | 7 to 8 / 10 to 11 ms |
| Frames over 50 ms while scrolling during load, 3 runs, desktop | 1 to 3 | | 0 to 2 |
| The same, phone (390 px) | 0 | | 0 to 2 |
| Every paragraph on screen formatted, desktop / phone | | | 0.3 to 0.5 s / 0.4 to 0.5 s |
| Paragraphs formatted 5 s after load without scrolling, desktop / phone | | 40 of 40 | 9 / 7, the rest as they come near |

The evaluator measured the first round at 58 to 70 / 81 to 109 ms and 26 to 33 long frames on its machine; these numbers are from this one, so compare each column with its own Before.

The speed suite (S1 to S3) passes after the fix. Its Write keystroke check types into one 2,100-word paragraph; it could carry a forty-paragraph page by seeding forty points in S3's piece, at the cost of seeding time and a new budget, which is the owner's call.

## References (Mobbin, web)

- Bonsai, a proposal with a section heading, a paragraph and a bulleted list (1f2fa9d2), and its selection toolbar (79aa2c69). Taken: lists and emphasis inside a section's text, under its heading. Not taken: the alignment and colour controls.
- Grammarly's document (923a4add) and Jasper's editor (d5f93392). Taken: numbered sections with paragraphs and lists under each, the shape of an essay's points. Not taken: the fixed toolbar at the foot or top, and "Ask AI".
- Dovetail, a small selection toolbar over a heading (293a6147). Taken: confirms the small bar over the selection from decision 0022.
- Tana's document (4d9dbade) and Lightfield's note (7438b199): headings inside a section at the body's rank, with room above. Taken: a heading in a paragraph ranks under the point's, with space above. Not taken: Plane's and Langdock's (a9bf6376, 2e08531d) headings larger than the body, which here would outrank the point.
- Microsoft Loop (b22adc6b) and Fabric (591d24ca), "turn into" menus. Not taken: the long lists of heading levels and callouts; the slash list keeps 0022's five blocks.

## Rejected

- **A rich-text editor per paragraph.** Same reasons as 0022: it would write Markdown back from a model of its own.
- **The editor only in the paragraph with the cursor.** Every other paragraph would show its marks raw until clicked, which is not "as you type". The paragraphs near the screen are formatted before the writer reaches them.
- **Making all the editors at once, or one a task from the start.** Forty at once blocked a phone for up to a second; one a task kept the page busy for two seconds and made scrolling stutter.
- **Rendering Markdown in the tries box.** The box shows one sentence while the writer weighs its words; the marks as typed are what is being chosen. The words around the box are rendered.
- **Rewriting old-cut paragraphs on load.** Opening an essay must change nothing.
