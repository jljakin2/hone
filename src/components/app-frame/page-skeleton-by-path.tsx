"use client";

import { usePathname } from "next/navigation";

const fits = (path: string, pathname: string) =>
  new RegExp(`^${path.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]+")}/?$`).test(pathname);

/**
 * The page while the writer's session is read: the skeleton of the page at
 * this address, picked from `pages` (see route-skeletons.tsx), or `fallback`,
 * the empty bar, for an address no page answers.
 */
export function PageSkeletonByPath({
  pages,
  fallback,
}: {
  pages: { path: string; page: React.ReactNode }[];
  fallback: React.ReactNode;
}) {
  const pathname = usePathname();
  return pages.find((one) => fits(one.path, pathname))?.page ?? fallback;
}
