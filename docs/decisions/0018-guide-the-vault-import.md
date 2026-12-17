# 0018: Guide the vault import

Date: 2026-12-16. The owner asked for "a guided walkthrough of exactly how to bring in the notes from obsidian". Import works once the right folder is picked. Getting to that folder is the hard part.

## Chosen

- **The guide is written into the page.** There is no wizard, modal or tour, and a writer who knows where the vault is never touches it. Decision 0006 already turned down a step-bar wizard, and the juicer rule rules out modes and extra clicks.
- **The fastest way in is always in view.** Two numbered lines sit above the drop box:
  1. In Obsidian, right-click any note and choose Reveal in Finder (Show in system explorer on Windows and Linux).
  2. Drag the vault folder onto this page, or press Choose a folder. The vault's folder has the vault's name, which is shown at the bottom left of Obsidian.

  The whole page takes a drop, not only the box.
- **"Where is my vault?" opens in place.** It is a shadcn Collapsible under a quiet ghost button, with short numbered sections:
  - From inside Obsidian: Copy path, from the system root.
  - On a Mac: ⌘ Shift G in the picker, then paste the path.
  - On Windows: paste the path into the picker's address bar.
  - Synced with iCloud: iCloud Drive → Obsidian, then the hidden folder through ⌘ Shift G, then Keep Downloaded.

  The writer's own computer comes first, read from the user agent. Until the page knows, it uses a neutral order. Keys are shown with the shadcn Kbd component.
- **Phones: tell them plainly, offer only what works.** caniuse-lite 1.0.30001833 (in `node_modules`) lists `webkitdirectory` as supported on iOS Safari 18.4+, Chrome for Android and Firefox for Android. It lists it as unsupported on Samsung Internet, Opera Mobile and UC Browser. Folder drag-and-drop does not apply on a phone.
  - The page treats a coarse pointer with no hover as a phone, and checks for `webkitdirectory` on `HTMLInputElement.prototype`.
  - Where the browser cannot pick a folder, the page says only "Bringing in a vault needs a computer." There is no picker.
  - Where it can, the page says a computer is the surest way, and keeps Choose a folder with two phone steps. Only iPhones and iPads are told about iCloud Drive → Obsidian; an iPad asking for the desktop site is known by its touch screen (`navigator.maxTouchPoints`).
  - The real iOS and Android folder pickers are not tested here. Playwright emulates the phone in desktop Chromium.
- **Wrong folders are named before anything is read.** `checkFolder` in `src/lib/vault/check.ts` reads only the paths. A vault is a folder holding `.obsidian/`. A vault inside another vault counts as part of it, one inside a hidden folder (such as `.trash/`) is ignored, and two vaults with the same name are shown by their paths.
  1. More than one vault in the pick: it says "You picked “Obsidian”. It holds 2 vaults: Home and Work. Choose one of them." Each vault gets a "Bring in “Home” only" button, up to five. Past five, only the names are listed.
  2. One vault below the top of the pick: it says "You picked “Documents”. Your vault is “Notes”, inside it at Writing/Notes. Choose “Notes”." It adds a "Bring in “Notes” only" button.
  3. No Markdown note outside hidden folders: it says what was picked, how many files it holds, and to choose the folder with the vault's name.

  In all three cases nothing is imported. The buttons narrow the files already picked, with paths as if the vault itself had been picked, so a later import of the vault matches by path.
- **A folder inside a vault gets a notice, not a block.** The notice shows when there is no `.obsidian/` at the top, at least three links point at notes not in the folder, and those are a third or more of all its links. Each target is counted once per note, over every note in the folder, so a second import of the same folder gives the same answer. It says what was picked and to choose the folder above it. Import stays available, because a plain folder of Markdown is a valid pick, and vaults often link to notes not written yet.

## Obsidian's words, and where they come from

Every Obsidian label shown comes from the `obsidianmd/obsidian-help` repository (English), commit `50c20c5`, 2026-12-14. help.obsidian.md was not reachable from the session.

- "Reveal in Finder" on macOS and "Show in system explorer" on Windows and Linux. They are in the right-click menu of a file in the File explorer. `en/Plugins/File explorer.md`, `en/User interface/More options menu.md`.
- "Copy path" copies the location "as an Obsidian URL, from the vault folder, or from the system root". `en/Plugins/File explorer.md`. The desktop label of the last choice is not given in bold, so the page says "the one from the system root" and does not quote a label.
- "Vault profile" at the bottom of the left sidebar, and "the name of a vault and the underlying folder are the same". `en/Files and folders/Manage vaults.md`.
- `.obsidian` sits at the root of the vault and is hidden by most systems. `en/Files and folders/How Obsidian stores data.md`. The config folder can be renamed (`en/Files and folders/Configuration folder.md`), so a renamed one is not recognised.
- "iCloud Drive → Obsidian", "iCloud Drive/Obsidian/[Your Vault Name]", and "Keep Downloaded" on macOS 15 and later. `en/Getting started/Sync your notes across devices.md`.
- **Not confirmed by Obsidian's help:** the hidden path `~/Library/Mobile Documents/iCloud~md~obsidian/Documents`. It follows Apple's naming for an app's iCloud folder (the bundle id `md.obsidian`). That is why it comes second, after iCloud Drive → Obsidian. ⌘ Shift G is macOS's Go to Folder in any open panel.

## References (Mobbin)

- Mistral's "Import from ChatGPT": https://mobbin.com/screens/67edd499-4a1f-4e72-8255-a707bc3e3ef4. Two numbered steps, each with the menu path to follow written as "A → B → C". Taken: short numbered lines and arrow paths. Not taken: the modal.
- Evernote's import settings: https://mobbin.com/screens/8c79fcff-5135-4dbc-af4a-282970dac0f3. A quiet "How to" block under the dashed drop area. Taken: the help sits under the drop box, in the page, in the same quiet type.
- Notion's import: https://mobbin.com/screens/244b511b-a7ea-4a87-ab0e-024b867294cd. One line of help and a "Learn more" link out. Not taken: sending the writer to a help centre. The steps stay on the page.
- Fabric's "Import from MyMind": https://mobbin.com/screens/c9782d99-60a3-4c17-984e-eacf4aefbac6. A page of steps with a screenshot each. Not taken: it is the help-centre wall the page must not become.
- Calendly's CSV import: https://mobbin.com/screens/2c3955d1-f994-4494-b0d9-4b672af38d93. A tips panel inside a modal step. Mailchimp: https://mobbin.com/screens/fbd1072d-f46f-4ad1-ad58-771162e225fa. Help in a chat bot. Not taken: both put help in a mode or a side channel.
- No Mobbin screens turned up for the Craft, Reflect, Bear, Capacities, Tana or Readwise importers, or for a phone screen that says "use a computer".

## Rejected

- **A wizard, modal or tour.** Ruled out by 0006 and the juicer rule.
- **Importing a wrong pick as it is.** A folder holding several vaults would mix them. One above a vault would put every path under an extra folder.
- **Blocking a folder with no `.obsidian/`.** Plain Markdown folders are welcome, and some browsers may leave hidden folders out.
- **A picker on every phone.** On Samsung Internet it would open a file picker that cannot pick a folder.

## Not built

- Android's vault location: Obsidian's help does not say where it is.
- A config folder renamed from `.obsidian`.
