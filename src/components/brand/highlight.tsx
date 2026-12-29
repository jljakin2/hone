import { wordmark, wordmarkSmall } from "@/components/brand/logo-drawings";
import { cn } from "@/lib/utils";

/**
 * One word with the logo's own highlighter pass behind it (docs/brand.md): the
 * same chisel start, tilt and dry lift-off, stretched to the word. The word
 * keeps the colour of the text around it in both themes. Once per screen at
 * most. The word never breaks across lines, so the pass is never split. `small`
 * is the pass of one dry strand, for words the size of a label.
 */
export function Highlight({ small = false, children }: { small?: boolean; children: React.ReactNode }) {
  const { pass, passTransform } = small ? wordmarkSmall : wordmark;
  return (
    <span className="relative inline-block whitespace-nowrap text-hone-foreground">
      {/* Sized by its frame, so a button's own rule for its icons leaves it alone. */}
      <span
        aria-hidden="true"
        data-pass=""
        className={cn("absolute overflow-hidden", small ? "-inset-x-[0.6em] top-[0.12em] -bottom-[0.02em]" : "-inset-x-[0.08em] top-[0.2em] bottom-[0.02em]")}
      >
        <svg viewBox={small ? "-13 -48 225 56" : "-14 -48 230 56"} preserveAspectRatio="none" className="block size-full fill-hone">
          <path d={pass} transform={passTransform} fillRule="evenodd" />
        </svg>
      </span>
      <span className="relative">{children}</span>
    </span>
  );
}

/**
 * The label over anything Hone offers the writer, and over what it says when
 * it has nothing to offer: always these words, always on the pass. The
 * controls and the writer's own notes under it stay plain.
 */
export function SuggestedByHone() {
  return <Highlight small>Suggested by Hone</Highlight>;
}
