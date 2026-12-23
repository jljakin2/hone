# 0041: The graph is a map

Date: 2026-12-23. Option C of three mocks: a topic atlas with a focus mode.

- **Tags make the land.** 279 of 686 items link to nothing, so shared tags, not links, decide where an item sits. A region is named by one of the writer's own tags, never by generated words.
- **Places are kept in `map_places`**, worked out once and never moved. A new item goes near its tags. Only when more items are new than placed is the whole map laid out again.
- **Three levels:** topics with counts, then tags, then titles and links. Names are ranked region, tag, item, and one that would touch another is left off. Borders and links stop at a name, and a name under a panel moves or goes. Topics names no single item, so none looks more important than the rest.
- **Shape says what an item is:** a book, a ring that fills once an atomic essay uses it, an index card. Not colour, and with a legend.
- **Filters dim and count; they never move an item or a border.** Focus is a layer over the map, so Escape returns to the same place.
- **React Flow is the camera, a canvas draws.** 700 items as page elements would not stay smooth. No new dependency. Library facts came from the installed types and docs: Context7 was over its limit.
- **From Mobbin:** ranked names ([Google Maps](https://mobbin.com/screens/5938106d-dfb7-477f-b580-8fbb9aa52282)), counts that split on zoom ([H&M](https://mobbin.com/screens/faaa387d-1b69-47e5-93e9-6b31f5e1e614)), legend and quiet zoom ([Felt](https://mobbin.com/screens/ab571316-191e-4a53-ae16-afb91f3ccfc8)), the card by a pin ([Airbnb](https://mobbin.com/screens/4f8dca21-ac00-4bd0-88df-5e1f0b1f9554)), the small map ([Vapi](https://mobbin.com/screens/454cc4f3-78e6-4390-b853-9413b51a64b7)), grey ground ([Gentle Monster](https://mobbin.com/screens/9bd2f452-be5d-4cb9-a7c3-3af93b2d5d89)).
- **Rejected:** a force layout run on every open, as in [Profound's hairball](https://mobbin.com/screens/2208a78b-e153-4a3a-ab4d-83e0bfa1fbd4): it moves each time and says nothing zoomed out. Tags as nodes. Dragging or renaming regions, for now.
