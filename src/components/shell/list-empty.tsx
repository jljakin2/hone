import Image from "next/image";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

import flowerDark from "./plants/flower-dark.webp";
import flowerLight from "./plants/flower-light.webp";
import sprigDark from "./plants/sprig-dark.webp";
import sprigLight from "./plants/sprig-light.webp";

/**
 * The garden's plants (decision 0066): a sprig still in bud where nothing has
 * been kept yet, a flower where the writer has cleared the list, and the same
 * flower smaller for the inbox, which is cleared every day.
 */
const plants = {
  sprig: { light: sprigLight, dark: sprigDark, width: 52, height: 100 },
  flower: { light: flowerLight, dark: flowerDark, width: 54, height: 92 },
  smallFlower: { light: flowerLight, dark: flowerDark, width: 36, height: 61 },
};

function Plant({ name }: { name: keyof typeof plants }) {
  const { light, dark, width, height } = plants[name];
  // Loaded lazily, so only the one for the theme in use is fetched.
  const image = { width, height, unoptimized: true };
  return (
    <>
      <Image {...image} src={light} alt="" className="dark:hidden" />
      <Image {...image} src={dark} alt="" className="hidden dark:block" />
    </>
  );
}

/**
 * A list with nothing in it, the same on every page (decisions 0050 and 0066):
 * where the list's first row would be, one plain line saying what belongs here,
 * then the one thing that starts it, and no box. A list never used, or one the
 * writer has just cleared, has a small plant over the line; a search with no
 * matches never does. On a canvas, which has no first row, it sits in the middle.
 */
export function ListEmpty({
  children,
  action,
  plant,
  centred = false,
  className,
}: {
  /** One line: what goes here, or what was asked for and not found. */
  children: React.ReactNode;
  /** One `EmptyAction`. */
  action?: React.ReactNode;
  /** The plant over the line, where the list is new or cleared. */
  plant?: keyof typeof plants;
  /** In the middle of a canvas. */
  centred?: boolean;
  className?: string;
}) {
  return (
    <div
      data-slot="list-empty"
      className={cn(
        "flex min-h-touch flex-wrap items-center gap-x-step-3 md:min-h-row",
        centred && "absolute inset-0 flex-col flex-nowrap justify-center gap-y-step-2 p-step-5 text-center",
        className,
      )}
    >
      {/* On a phone held sideways a canvas has no room for it: the action would go under the dock. */}
      {plant && (
        <div className={cn("flex w-full", centred && "justify-center [@media(max-height:26rem)]:hidden")}>
          <Plant name={plant} />
        </div>
      )}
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
