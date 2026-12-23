# 0041: The graph is a board

Date: 2026-12-23. Third try. The scatter with zones was rejected twice; this is a plain board in the manner of Mural.

- **Three objects, told apart by shape, size and colour:** a source is a wide white card with a book, a primitive a square sticky in the colour of its kind (with the kind written on it), an atomic essay an index card under a clay rule. A sticky an essay uses has a clay corner.
- **A tidy grid, not a scatter.** Each source sits over its stickies; stickies with no source sit under "No source", by kind; empty sources and atomic essays have rows of their own. Headings are the writer's titles or plain facts.
- **Places are kept in `map_places`**, worked out once, without chance, and never moved. A new item takes the first free cell after its own kind or source. Only when more items are new than placed is the board laid out again.
- **No lines until asked.** Pointing at or picking an item draws its links as curves and fades the rest.
- **Three zoom levels:** blocks with source and essay names (ranked, none overlapping), then sticky titles, then first lines. Text too small to read is hidden.
- **Tags are never objects.** Search finds titles and tags; a picked tag, or one choice from "Show", fades the rest and counts.
- **Chrome is two pills and a card:** search and Show top left, zoom bottom right. No legend, no minimap: the kind headings are the key.
- **React Flow is only the camera;** objects are page elements, so tokens and dark mode apply. No new dependency. Context7 was over its limit: library facts came from the installed types.
- **From Mobbin:** flat board and stickies ([Mural](https://mobbin.com/screens/3c89befa-941e-437a-921c-7718a0bc6acf)), floating pills ([Confluence](https://mobbin.com/screens/a5b3aaf9-3cca-466e-ad8c-14656922fad8)), curved connectors ([FigJam](https://mobbin.com/screens/8713f933-59a3-424f-b2a6-9347299667c5)), zoom control ([ClickUp](https://mobbin.com/screens/569bde32-22c9-447e-b9ca-a9c86be310fe)).
- **Rejected:** regions, relief and tag zoom levels (invented, and `region_tag_id` is dropped); a force layout; lines always on; a legend panel.
