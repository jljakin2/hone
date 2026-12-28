# Hone: the brand

Approved by the owner on 2026-12-19. One page. Screens follow `docs/design.md`; this page says how Hone looks and sounds wherever it shows itself.

## The idea

A hone is a whetstone. Hone is the stone, not the blade: the writer is the one who gets sharper. Hone helps them think; it never thinks for them.

Four words: **sharp, quiet, defiant, made by hand.**

The rebellion is loud at the door and silent inside. Sign-in, sign-up, the landing page and a shared card say it out loud ("Join the rebellion."). Inside the app, Hone stays out of the way: ink on grey, and the writer's words first.

## The logo

"hone" in EB Garamond, with one highlighter pass behind it: a blunt chisel start, edges nearly straight but not ruled, a tilt of 1.6° (3.2° on the h alone), and a lift-off where the nib runs dry. The pass sheds detail as it shrinks.

| Piece | Where | Size |
|---|---|---|
| Wordmark, full pass | Sign-in, sign-up, landing | 40 px and up |
| Wordmark, one dry strand | Top of the sidebar | 22 px tall |
| The h with a short pass | Icon rail, phone header, loading | 24 px |
| Favicon | Browser tab | Vector (`src/app/icon.svg`); a hand-drawn 16 px bitmap and 32/48 px in `src/app/favicon.ico` |
| App icon | Phone home screen | `src/app/apple-icon.png`, 180 px, the h a little left of centre on paper |

**Dark.** A highlight goes behind words and never changes their colour. Every letter is the same soft white as the rest of the app's text (`#e8e8e8`), and the pass deepens to a saturated ochre (`#8c5c03`, `oklch(0.515 0.108 74)`), about 4.7:1 under the letters. A dimmed, greyed amber (`#765e28`) was tried and rejected: it turns to mud below 24 px. Full amber with ink letters was tried and rejected: the word went two-tone and flipped colour under the pass.

**One colour.** Hatched pass for print; the pass knocked out of solid ink below 24 px. Never an outline.

**In code.** `src/components/brand/logo.tsx` draws it inline from the tokens, so it follows the theme with no second image. The outlines are in `logo-drawings.ts`, copied from the final logo files.

## Colour

The app is ink on grey. There is **one accent: highlighter amber**, `--hone` with `--hone-foreground` on it, in `src/app/globals.css`.

- Amber is only ever a **fill behind text**, and the text keeps its own colour on it: ink in light, soft white in dark. Never text, never a border, never an icon colour.
- It appears in two places only: **the logo**, and **where Hone itself speaks**, such as a suggestion or a question Hone offers.
- It never means anything alone: whatever sits on it carries a text label saying it is from Hone.
- **Nothing the writer wrote is ever amber.** The amber marks Hone's voice, so the writer can always tell their thinking from an offer.
- Ink on amber is about 11:1 in light; in dark the amber deepens to ochre and the soft white text on it is about 4.7:1.
- Red stays for destruction and errors. Green belongs to the garden's small painted plants (decision 0066), and is never an interface colour. No plant is amber.

## Type

- **Geist** for the interface and for everything the writer reads and writes.
- **EB Garamond** (`font-brand`) for brand moments only: the logo's letters, the line at the door, landing headlines. Never in the working app.

## Voice

Plain words. Short sentences. Second person: "your notes", "you". Say what happens, not what the technology is.

Never: "AI-powered", a sparkle icon, exclamation marks.

At the door: "Join the rebellion." Inside: quiet, plain labels.

## Logo files

The full set is in `docs/brand/logo/`, as SVG. The app draws its own logo from `src/components/brand/`; these are for everything outside it.

| File | Use |
|---|---|
| `hone-wordmark.svg`, `hone-wordmark-dark.svg` | The logo, on light and on dark grounds. |
| `hone-wordmark-small.svg`, `hone-wordmark-dark-small.svg` | The logo under about 120px wide: the marker's end is simpler. |
| `hone-mark.svg`, `hone-mark-dark.svg` | The small "h", where the word does not fit. |
| `hone-app-icon.svg`, `hone-app-icon-dark.svg`, `hone-app-icon-tinted.svg` | App icons: light, dark, and tinted for a themed home screen. |
| `hone-avatar.svg` | A circle crop, for social accounts. |
| `hone-favicon.svg`, `hone-favicon-16.svg`, `hone-favicon-16-dark.svg` | Browser tab; the 16px ones are drawn on the pixel grid. The app's own `src/app/icon.svg` switches to the dark colours on a dark tab strip. |
| `hone-wordmark-one-colour-hatched.svg` | One ink, for print. |
| `hone-wordmark-one-colour-solid.svg`, `hone-mark-one-colour.svg` | One ink, for cloth, engraving and anything under 24px. |
