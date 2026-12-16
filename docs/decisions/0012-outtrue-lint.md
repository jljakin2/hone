# 0012: Lint with Outtrue

Date: 2026-12-15.

## Chosen

- **Outtrue through ESLint.** `outtrue` 1.1.0 is a plugin in `eslint.config.mjs`, so `pnpm lint` runs it on every `.ts` and `.tsx` file beside the Next.js rules, on commit, on push and in CI, with warnings failing. `@typescript-eslint/parser` already comes with `eslint-config-next`, so nothing else was added.
- **The `recommended` preset.** `src/components/ui` is set as the place primitives live.
- **Fixed, not silenced.** 179 findings, all fixed except where a rule is turned off with a reason in `docs/checks.md`. Physical sides became logical ones. Headings got `text-balance` and short paragraphs `text-pretty`. `<label>` became `Label`, and the raw buttons became `Button`. The sign-in actions moved to `src/lib/auth/actions.ts`, so components no longer import from `src/app`. The tag picker's remove control became a part of `ui/combobox`.
- **Variants instead of restyles.** Where a page restyled a primitive the same way twice or more, the primitive got a variant:
  - Button `muted`.
  - SidebarMenuButton `muted` and `static`.
  - Textarea `page`: no fill, and the type of the page around it.
  - Input `bare`, for the note title.

  A one-off moved to an element of the page's own: a wrapper, or a child span.
- **Stones are a design-system primitive.** `src/components/ui/stone.tsx` holds the centre, near and far stones of the stepping-stones map as one set of variants. It renders a link, or a button while picking, so a stone keeps its native `disabled`.
- **The workspace's letter is a square of its own.** It was an Avatar forced square, which still drew a round outline inside the square. It is now a plain span at the same size, with no outline.
- **Dark-theme contrast fixed in the tokens.** Muted text on muted and destructive text on the background measured under 55 Lc (APCA) in the dark theme. The smallest change that passes:
  - `--muted-foreground`: from `oklch(0.708 0 0)` to `oklch(0.75 0 0)`.
  - `--destructive`: from `oklch(0.704 0.191 22.216)` to `oklch(0.748 0.152 22.216)`. The chroma came down so the colour sits inside sRGB.

  The light theme is unchanged.

## References (Mobbin)

Each change a writer can see, beside a shipped screen that does the same:

- **Delete note stays red on hover.** Before, it turned to the text colour on hover. Attio's view menu shows Delete in red among plain items (https://mobbin.com/screens/a1cca18c-6359-46c4-a986-a46332943a05). Taken: a destructive action keeps its red rather than taking the neutral colour of the actions beside it.
- **The square workspace letter without a round outline.** Expensify's Workspaces list marks a workspace with a letter in a rounded square and no outline (https://mobbin.com/screens/fe702d41-2c6b-470c-a94d-39b6758b2658). Taken: the square letter. Not taken: its colour fill.
- **The ideas field ends before its buttons.** On hover the field now narrows instead of running under them. Klaviyo's "Edit social links group" panel puts the up, down and delete buttons beside the field, outside its border (https://mobbin.com/screens/c552b436-f246-4ebf-be95-78cd05aae920). Taken: the border stops where the buttons start. Not taken: buttons that are always shown; ours still appear on hover, on focus and on touch screens.
- **The write page's text sits 2px further left.** It now uses the Textarea's own padding. Airbnb's "Create your description" step gives its long text field the same inner padding as its other fields (https://mobbin.com/screens/13dbc5c8-319d-44a5-99f7-da8745f98274). Taken: one padding for every field.

## Rejected

- **Oxlint as a second linter.** Outtrue runs in either one. ESLint already runs in the hooks and CI, so a second linter would be a second command and a second config for the same rules.
- **The `strict` preset now.** It would add 7 findings: `stable-live-region` 3, `no-transition-all` 3 and `contain-overlay-scroll` 1. Left for the owner to decide.
- **A baseline of existing findings.** It hides what is wrong today instead of fixing it.
- **Patching the four low-contrast call sites to `text-foreground`.** That hides a token problem and flattens the hierarchy.
- **Rewriting shadcn's components to pass every rule.** In `src/components/ui`, the rules that would mean rewriting them are off. The findings there with a simple fix were fixed in place.
