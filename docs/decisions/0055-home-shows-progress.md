# 0055: Home shows progress

Date: 2026-12-26. The owner would rather open on numbers that motivate him and on his own old notes than on lists of recent things. Replaces the home of 0014; its sidebar stands.

- **Chosen:** a year of days with a count over it, the numbers for the week, month and year beside the ones before, one row back to the essay in progress, what was written on this day in earlier years, and three primitives at random. `docs/design.md`, "Home", says how each behaves.
- **References (Mobbin).** [Typefully Analyze](https://mobbin.com/screens/76440502-7d68-4c87-a52d-cbfebfc53e84) and [Cursor usage](https://mobbin.com/screens/5e0de5f5-a660-4a26-b8fd-ec6cdda7a002): the grid with month names, a count above, a fewer-to-more key. Placify ([a year ago](https://mobbin.com/screens/97131f49-3784-4b98-91c2-9706fe93854a), [two](https://mobbin.com/screens/a32b6b5c-3da9-4d88-ae47-b795c5f510a9)): one old entry quoted under how long ago it was. Not taken: streak flames, rewards, coloured tiles, emoji.
- **The day written is a generated column** (`notes.written_day`), read by the database from the file's date line, so an older build's save and an edited date line keep it right. It is text: a day that never was must not refuse a save.
- **`note_links.imported`** marks a link an import made, and the import, delete and undo keep it. Existing links were marked where both ends are vault files and the link came within an hour of them or in a batch.
- **It opens on the past year,** not the calendar year, which is empty every January.
- **Fixed steps for the fill** (1, 2, 4, 7 things), not shares of the busiest day, so a day reads the same in every year.
- **Rejected:** counting undated vault files on the day of the import; a card for each period, twelve boxes for a table's worth of numbers; a phone grid that scrolls sideways; a chart library.
- **No motion.** Home is opened many times a day.
