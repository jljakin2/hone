# Lessons

One line each time a card comes back to Rework: date, card, what was missed. Read before starting any card. A second lesson of the same kind becomes a test, or a proposed rule for AGENTS.md.

| Date | Card | What was missed | Became |
|---|---|---|---|
| 2026-12-13 | HON-1 | The section names were guessed and left as an open question on the card instead of being asked before the build. The owner chose Inbox, Notecards and Essays. | Nothing yet; first of its kind. |
| 2026-12-16 | Live app review | The app frame and the home page were never designed past card 2: the /shell comparison scaffolding shipped on the home page, the sidebar was a flat list with account actions piled at its foot, and no one checked the whole app end to end as a writer would use it. | Nothing yet; first of its kind. |
| 2026-12-16 | Live app review | The inbox was built as a one-line form with an Add button. Capture must be frictionless and take any form (words, links, images), with no save step, because the inbox is the most non-linear point of the method. | Second of its kind (screens built as forms without the product's intent): tests that capture is multi-line, focused on arrival and has no save step; a rule proposed for AGENTS.md. |
| 2026-12-16 | #96 | The inbox was turned into a wall of cards with the capture always open on top. The owner wants an organized table of what is in the inbox, and an Add button (or N) that opens the free-form capture. Fixing the form went too far the other way: the whole page became the capture. | Nothing yet; first of its kind. |
| 2026-12-16 | Inbox as a table, first build (no pull request) | An N pressed just as the last capture closed lost the words typed after it; N from another page waited on a page change; a phone cut off older dates; and a row whose save had not landed looked dead when clicked. The build was checked by unit tests only, never in the running app. | Nothing yet; first of its kind. |
| 2026-12-16 | note-saves-itself (#115) | A layout change that drops a feature named in docs/product.md needs the owner's OK first; the stones became a list and lost the graph. | Nothing yet; first of its kind. |
| 2026-12-17 | #134 | The capture opened too small to write in, and adding an image was a bare icon floating beside the words that did not read as a control. | Third of its kind (screens built without the product's intent): tests that the capture drawer opens near full height on a phone, its writing area is tall on a computer, and adding an image is a labelled button at least 44px tall. |
| 2026-12-19 | #147 | The pull request was handed to the owner without anyone reading its CI result; browser test A14 had failed there twice in a row. | Nothing yet; first of its kind. |
