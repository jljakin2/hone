import { Painted } from "@/components/shell/plants/painted";
import linksDark from "@/components/shell/plants/links-dark.webp";
import linksLight from "@/components/shell/plants/links-light.webp";
import { cn } from "@/lib/utils";

const most = 5;
const width = 14;

/**
 * A sprig with a leaf for each link, up to five, after the count it repeats
 * (decision 0066). The five stand side by side in one image, loaded before the
 * first link is made, so a link added or undone shows at once.
 */
export function LinkSprig({ links }: { links: number }) {
  const leaves = Math.min(links, most);
  return (
    <span aria-hidden="true" data-leaves={leaves} className={cn("relative -ms-1 h-4.5 w-3.5 shrink-0 -translate-y-px self-center overflow-hidden", !leaves && "invisible")}>
      <span className="absolute inset-y-0 start-0 flex" style={{ transform: `translateX(${-width * Math.max(0, leaves - 1)}px)` }}>
        <Painted light={linksLight} dark={linksDark} width={width * most} height={18} className="max-w-none" />
      </span>
    </span>
  );
}
