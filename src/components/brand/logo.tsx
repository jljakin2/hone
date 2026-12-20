import { cn } from "cn";
import { useId } from "react";

import { type LogoDrawing, mark, wordmark, wordmarkSmall } from "@/components/brand/logo-drawings";

const drawings = { wordmark, "wordmark-small": wordmarkSmall, mark } satisfies Record<string, LogoDrawing>;

/**
 * The Hone logo: "hone", or its h, with one highlighter pass behind it
 * (docs/brand.md). Drawn inline from the theme's tokens, so it follows light
 * and dark with no second image: the pass is always full amber, the letters on
 * it stay ink, and what rises above it takes the text colour around it. Size it
 * by height; the width follows.
 */
export function Logo({ variant, className }: { variant: keyof typeof drawings; className?: string }) {
  const drawing = drawings[variant];
  // useId's characters are not all allowed in url(#…).
  const id = `logo${useId().replace(/[^\w-]/g, "")}`;
  const [x, y, width, height] = drawing.viewBox.split(" ").map(Number);
  const pass = <path d={drawing.pass} transform={drawing.passTransform} fillRule="evenodd" />;

  return (
    <svg
      viewBox={drawing.viewBox}
      role="img"
      aria-label="Hone"
      className={cn("w-auto shrink-0", className)}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <clipPath id={`${id}-on`}>{pass}</clipPath>
        {/* A mask reads lightness, not colour: white shows the letters, black hides them. */}
        <mask id={`${id}-off`} maskUnits="userSpaceOnUse" x={x - 50} y={y - 50} width={width + 100} height={height + 100}>
          <rect x={x - 50} y={y - 50} width={width + 100} height={height + 100} fill="white" />
          <g fill="black">{pass}</g>
        </mask>
      </defs>
      <g className="fill-hone">{pass}</g>
      <path d={drawing.letters} className="fill-hone-foreground" clipPath={`url(#${id}-on)`} />
      <path d={drawing.letters} className="fill-current" mask={`url(#${id}-off)`} />
    </svg>
  );
}
