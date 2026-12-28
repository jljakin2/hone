import { cn } from "@/lib/utils";

import { type LogoDrawing, mark, wordmark, wordmarkSmall } from "@/components/brand/logo-drawings";

const drawings = { wordmark, "wordmark-small": wordmarkSmall, mark } satisfies Record<string, LogoDrawing>;

/**
 * The Hone logo: "hone", or its h, with one highlighter pass behind it
 * (docs/brand.md). Drawn inline from the theme's tokens, so it follows light
 * and dark with no second image. The pass goes behind the word and never
 * changes its colour: every letter is the text colour, on the amber in light
 * and on its deeper ochre in dark. Size it by height; the width follows.
 */
export function Logo({ variant, className }: { variant: keyof typeof drawings; className?: string }) {
  const drawing = drawings[variant];

  return (
    <svg
      viewBox={drawing.viewBox}
      role="img"
      aria-label="Hone"
      className={cn("w-auto shrink-0", className)}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d={drawing.pass} transform={drawing.passTransform} fillRule="evenodd" className="fill-hone" />
      <path d={drawing.letters} className="fill-hone-foreground" />
    </svg>
  );
}

/**
 * The h in the middle of a page that is still loading, over the words that say
 * so, if there are any. It waits a moment, so a quick page never blinks it.
 */
export function LoadingMark({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-step-3 text-center motion-safe:animate-in motion-safe:fill-mode-backwards motion-safe:delay-700 motion-safe:fade-in">
      <Logo variant="mark" className="h-6" />
      {children}
    </div>
  );
}
