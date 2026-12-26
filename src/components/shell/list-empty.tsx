import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

/**
 * A list with nothing in it, the same on every page (decision 0050): where the
 * list's first row would be, one plain line saying what belongs here, then the
 * one thing that starts it. No picture and no box. On a canvas, which has no
 * first row, the same line sits in the middle.
 */
export function ListEmpty({
  children,
  action,
  centred = false,
  className,
}: {
  /** One line: what goes here, or what was asked for and not found. */
  children: React.ReactNode;
  /** One `EmptyAction`. */
  action?: React.ReactNode;
  /** In the middle of a canvas. */
  centred?: boolean;
  className?: string;
}) {
  return (
    <div
      data-slot="list-empty"
      className={cn(
        "flex min-h-touch flex-wrap items-center gap-x-step-3 md:min-h-row",
        centred && "absolute inset-0 flex-col justify-center gap-y-step-2 p-step-5 text-center",
        className,
      )}
    >
      <p className="py-step-2 text-ui text-pretty wrap-anywhere text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}

/**
 * The one thing that starts a list, after its empty line: quiet beside the
 * words, a thumb tall on a phone. A link with `href`, a button with `onClick`.
 */
export function EmptyAction({
  children,
  href,
  onClick,
  keys,
}: {
  children: React.ReactNode;
  href?: string;
  onClick?: () => void;
  /** The key that does the same from anywhere. A phone has no keys. */
  keys?: string;
}) {
  const hint = keys && (
    <Kbd aria-hidden="true" className="max-md:hidden">
      {keys}
    </Kbd>
  );
  const shape = "max-md:h-touch max-md:px-step-3 md:has-[kbd]:pe-step-1";
  return href ? (
    <Button variant="outline" size="bar" className={shape} nativeButton={false} render={<Link href={href} />}>
      {children}
      {hint}
    </Button>
  ) : (
    <Button type="button" variant="outline" size="bar" className={shape} onClick={onClick}>
      {children}
      {hint}
    </Button>
  );
}
