# 0027: The brand in the app

Date: 2026-12-19. The owner's words: "Let me see it applied in the product", with the logo he chose: "hone" in EB Garamond behind one highlighter-amber pass. The brand is on one page in `docs/brand.md`.

## Chosen
- **The logo drawn inline from tokens** (`src/components/brand/logo.tsx`): the pass in `--hone`, every letter in `--hone-foreground`, the text colour. Light and dark come from the theme class, so there is no second image and no flash. The wordmark sits above the workspace menu, drawn the same in the sidebar's skeleton so nothing moves; the h replaces it on the icon rail and sits beside the toggle on a phone.
- **Sign-in and sign-up:** the full wordmark, then "Join the rebellion." in EB Garamond, over the form as it was. EB Garamond loads through `next/font` beside Geist, as `font-brand`.
- **Amber as a token pair**, held by a unit test to AA for the text on it and to more than 30° of hue from the destructive red. Reworked 2026-12-21 (#152): in dark the pass deepens to ochre `oklch(0.515 0.108 74)` under the app's soft white, because a highlight never changes the colour of the words on it. No screen yet shows anything Hone offers (Gather says "Hone suggests nothing here"), so the amber is only in the logo for now.
- **Icons:** `icon.svg` (vector, ochre pass and light letters on a dark tab strip), `favicon.ico` with the hand-drawn 16 px h, and a 180 px `apple-icon.png` for a phone's home screen.

## References
Mobbin was not connected in this session; the references found before it: Tines and Subframe sign-in (a mark alone on a near-empty page: taken, the logo over a plain form), WeTransfer (a serif wordmark over a plain form: taken, the serif only for the wordmark and one line). Linear's sidebar (decision 0014) keeps the workspace menu first among the rows; the logo sits above them, not in place of it.

## Rejected
Two images swapped by theme (a flash before the theme script, and two files to keep in step); dimmed, greyed amber in the dark (mud below 24 px); full amber with ink letters in the dark (the word went two-tone, the owner sent it back); a web manifest, which the sign-in proxy would answer with a redirect and which no card asks for.
