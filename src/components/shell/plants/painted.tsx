import Image, { type StaticImageData } from "next/image";

import { cn } from "@/lib/utils";

/** A painted plant, one image for light and one for dark. Decoration: a screen reader is told nothing. */
export function Painted({ light, dark, className, ...size }: { light: StaticImageData; dark: StaticImageData; width: number; height: number; className?: string }) {
  // Loaded lazily, so only the one for the theme in use is fetched.
  return (
    <>
      <Image {...size} src={light} alt="" unoptimized className={cn("dark:hidden", className)} />
      <Image {...size} src={dark} alt="" unoptimized className={cn("hidden dark:block", className)} />
    </>
  );
}
