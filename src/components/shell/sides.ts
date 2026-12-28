/**
 * What a row draws outside the words: its fill runs on into the page's margin
 * on both sides, so its words start and end where the page's do, and its "…"
 * comes up there. A phone's margin has no room for that: there the fill
 * reaches a little way out at the start, and the "…" is always in the row.
 */
export const rowSides = "-ms-step-2 ps-step-2 md:-mx-step-5 md:px-step-5";

/** Ground beside a heading that stays, as wide as a row's fill, so a filled row passing under it does not show at its sides. */
export const sidesGround =
  "before:absolute before:inset-y-0 before:-inset-x-step-2 before:-z-10 before:bg-background md:before:-inset-x-step-5";
