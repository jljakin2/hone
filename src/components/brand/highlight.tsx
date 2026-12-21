import { wordmark } from "@/components/brand/logo-drawings";

/**
 * One word with the logo's own highlighter pass behind it (docs/brand.md): the
 * same chisel start, tilt and dry lift-off, stretched to the word. The word
 * keeps the colour of the text around it in both themes. Once per screen at
 * most. The word never breaks across lines, so the pass is never split.
 */
export function Highlight({ children }: { children: React.ReactNode }) {
  return (
    <span className="relative inline-block whitespace-nowrap text-hone-foreground">
      <svg
        viewBox="-14 -48 230 56"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute -inset-x-[0.08em] top-[0.2em] bottom-[0.02em] h-[calc(100%-0.22em)] w-[calc(100%+0.16em)] fill-hone"
      >
        <path d={wordmark.pass} transform={wordmark.passTransform} fillRule="evenodd" />
      </svg>
      <span className="relative">{children}</span>
    </span>
  );
}
