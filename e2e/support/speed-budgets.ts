/**
 * How long the writer may wait, in milliseconds, page by page and action by
 * action. `e2e/speed.spec.ts` fails when anything takes longer. Each budget is
 * what was measured on the production build when it was set (the median of
 * five tries, or the 90th percentile of sixty keystrokes, lowest to highest
 * over five runs, in the comment), with headroom for a slower machine; see
 * docs/checks.md for how each is measured and docs/decisions/0017 for the
 * numbers. Lower one when the app gets faster. Never raise one to get green.
 */

/** From a click in the sidebar, the step bar or the workspace menu to the new page's frame and heading on screen. */
export const navigation = {
  /** Measured 2026-12-16. */
  desktop: {
    Home: 50, // 11 to 19
    Inbox: 50, // 16 to 23
    Notecards: 50, // 13 to 21
    Essays: 50, // 14 to 22
    Ideas: 60, // 14 to 22
    Gather: 60, // 10 to 19
    Arrange: 50, // 14 to 22
    Write: 50, // 15 to 18
    Import: 80, // 28 to 35
    Export: 100, // 21 to 40
    // Off until the note card puts the note's frame on screen before its data.
    // Measured 2026-12-16: 635 on a desktop, 957 on a phone.
    // Note: 100,
  },
  /**
   * 390 wide with the CPU slowed four times. Measured 2026-12-16. The sidebar's
   * links sit in a sheet that closes as the page changes; Import and Export
   * also run their tool's code for the first time on the way.
   */
  phone: {
    Home: 160, // 80 to 145
    Inbox: 160, // 71 to 132
    Notecards: 200, // 61 to 89
    Essays: 160, // 68 to 117
    Ideas: 100, // 31 to 50
    Gather: 80, // 27 to 56
    Arrange: 130, // 45 to 94
    Write: 100, // 49 to 75
    Import: 520, // 118 to 460
    Export: 500, // 179 to 373
    // Note: see above.
  },
} as const;

export type Place = keyof typeof navigation.desktop;

/**
 * A page load: from its first byte to the frame on screen, with the page's
 * placeholder or its heading in the page's place. What this guards, that the
 * frame comes with the first bytes, is checked in the HTML instead, where the
 * machine's load cannot move it (docs/checks.md). The time on screen swings
 * with that load: a desktop's 15 to 42 read 61 to 72, and a phone's 54 to 123
 * read 277, with other test runs on the same four cores. So it is held only
 * under a ceiling, which catches the frame waiting on something new, such as
 * a script, a font or a request.
 */
export const firstLoadCeiling = {
  desktop: 250,
  /** The CPU slowed four times. */
  phone: 750,
} as const;

/** From the writer's action to its result on screen, with every save held back a second. */
export const action = {
  "add an idea": 50, // 9 to 16
  "tick a tag in Gather": 50, // 7 to 12
  "add a note in Gather": 50, // 6 to 18
  "place a card from the tray": 50, // 8 to 13
  // The new piece's frame: the step bar, with Ideas current.
  "start a piece": 50, // 4 to 5
} as const;

/**
 * The 90th percentile of sixty keystrokes, each from the key to the frame that
 * shows it, with the CPU slowed four times. Read from the browser's Event
 * Timing, which rounds to 8 ms; one frame at 60 Hz reads as 16 to 24. A bare
 * textarea that grows with 2,100 words reads 24 to 32 on the same machine.
 */
export const keystroke = {
  "Write, 2,100 words": 80, // 56 to 72
  "a new idea": 48, // 24 to 32
  "Search notes": 32, // 16 to 24
} as const;
