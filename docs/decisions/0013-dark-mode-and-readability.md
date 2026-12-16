# 0013: Dark mode, and type set for reading

Date: 2026-12-15.

The owner asked for a dark mode and a pass to make readability top notch, since Hone is about reading, writing and thinking.

## Chosen

- **A theme menu in the sidebar.** "Theme" sits in the sidebar's footer under Import and Export notes. It opens a small menu, "Theme on this device", with Light, Dark and System, each with an icon; the current one is ticked and the menu closes on a pick. In the icon rail it is the icon with a tooltip; on a phone it is in the menu sheet. The sign-in and sign-up pages have no menu but follow the choice. The menu is `src/components/ui/dropdown-menu.tsx`, the parts of shadcn's base-nova dropdown menu Hone uses, written on Base UI's Menu by hand: the shadcn CLI could not reach its registry from this session, as with cards 8 and 10.
- **A choice for this device, not the account.** It is kept in localStorage by `next-themes`, which also follows the device under System and keeps tabs in step. No database column. One account on a phone and a laptop may want different themes; if the owner wants it to follow the account, that is a later card.
- **No flash.** A short script in `<head>` (`src/lib/theme.ts`) sets the class on `<html>` before anything is painted, and `<html>` carries the page colour. `next-themes` sets it again from the top of `<body>`, but a streamed page can paint a frame before the body arrives, and the browser test caught that frame painting light.
- **Dark, designed rather than inverted.** All in the tokens in `globals.css`; no component gained a `dark:` override, and React Flow already reads the tokens. The page is a dark grey (`oklch(0.17)`), not black. Text is a soft white (`0.93`), not pure white, so long text does not glare. Cards, menus, dialogs and the tries box sit one step lighter (`0.21`) with a hairline border; the sidebar one step darker (`0.15`). Muted text is `0.77`, destructive `oklch(0.77 0.14 22)`, and the focus ring `0.68`, so a ring at half strength still shows. shadcn's default blue for the sidebar's primary colour became the neutral of the rest.
- **Light, two tokens darker.** Muted text from `0.556` to `0.52`: it measured 4.3:1 on muted surfaces, under AA. Destructive from `oklch(0.577 0.245 27)` to `oklch(0.51 0.2 27)`: the delete-note dialog's red text on its own pink measured 3.8:1. Body text stays `0.145`, so secondary text is still plainly secondary.
- **Reading type.** Two tokens: `max-w-measure` (46ch, about 65 characters of Geist; a `ch` is a zero, wider than Geist's average letter) and `text-reading` (17px with a 1.75 line height, 16px on a phone). They set:
  - a note's body: about 64 characters a line at 1440px.
  - the write page's column, and its paragraphs (were 16px/1.75 at up to about 85 characters).
  - the tries box: each try and the new-try field (were 14px/1.5 and 16px/1.5).
  - a note's body beside the write page stays 14px in its narrow column, but in body colour rather than muted, with a 1.625 line height.
  Paragraph spacing is a blank line at the same leading inside a body, and 2rem between points on the write page.
- **A note's body is set in Geist, not Geist Mono.** The coordinator approved this on the owner's behalf. The body is a plain textarea, so there is no code to keep in mono. Bear, Obsidian's live preview and iA Writer's proportional modes all show Markdown source in a proportional face.
- **Floors as a browser test.** `e2e/readability.spec.ts` (see `docs/checks.md`): every screen in both themes passes axe's WCAG AA contrast rule, and text read at length is held to 7:1, at least 16px, a line height of at least 1.5, and 55 to 75 characters a line. On a 390px phone, no screen scrolls sideways.
- **Dependencies.** `next-themes` 0.4.6, what shadcn uses for Next.js: the stored choice, System and its changes, tabs in step, and no transitions while switching. `@axe-core/playwright` 4.14.1 (dev), for WCAG contrast that resolves real backgrounds and overlaps.

## References (Mobbin)

- Trello's account menu, a Theme submenu with Light, Dark and Match system: https://mobbin.com/screens/1583ec14-30be-4ca2-8696-e462aaa4b8ef. Taken: the choice in a small menu in the frame, as radio items. Not taken: thumbnails, and a submenu.
- Luma's menu, Theme with System, Light and Dark and a tick: https://mobbin.com/screens/5184b238-9433-4910-bc26-f60a30dbd8b0. Taken: the tick on the current choice.
- Canny's theme select, an icon beside each choice: https://mobbin.com/screens/77ba2100-7588-4fb6-8dc1-6c3020ae3bbc. Taken: sun, moon and screen icons.
- Wrike (https://mobbin.com/screens/2b7ff425-9f90-4cfb-aeb0-8e8e6d7ce3e5), Motion (https://mobbin.com/screens/1c6499f8-803c-49e9-99f0-d8d54d47be88) and Amplitude (https://mobbin.com/screens/75fb4ce8-674d-41a2-9877-12c21d704c37), pickers with a picture of each theme. Not taken: a page-sized picker for a three-way choice in an app with no settings page.
- OpenAI Platform's agent builder (https://mobbin.com/screens/395dde29-c7f9-4346-b241-41e7f6b02354) and Weavy (https://mobbin.com/screens/3b91d852-4907-4870-8f4a-753379910148), dark canvases. Taken: a dark grey board, cards one step lighter with a hairline border, a faint dot grid and thin grey connectors. Not taken: Vapi's coloured nodes (https://mobbin.com/screens/c516cb5f-61ff-47c6-afe6-277b639c2759).
- Sana (https://mobbin.com/screens/fd5a0a4e-ab62-44bf-96aa-155ae1f4d664) and Remote (https://mobbin.com/screens/6d561544-2624-4398-bdf5-33608895aeeb), documents in dark. Taken: soft white text on dark grey, and a surface one step off the page.
- Hashnode's dark editor: https://mobbin.com/screens/8ce83834-5c3c-418f-bd45-41dfd57c2d47. Not taken: pure white on pure black, which glares in long text.
- Linear: Mobbin returned only light screens (https://mobbin.com/screens/f00cc4fb-4083-43fc-a0fb-703a6c4ef771). Taken from Linear's structure: the sidebar a step darker than the content.

## Rejected

- **A theme column on the account.** A migration for a device preference.
- **A hand-written theme switcher without `next-themes`.** It would redo System, cross-tab sync and the no-transition switch. Only the head script is Hone's own.
- **Pure black and pure white in dark.** Glare and halation in long text.
- **A 65ch measure.** In Geist it is about 90 characters a line.
- **Tuning each component's colours.** Every fix went into the tokens, so a screen added later gets it.
