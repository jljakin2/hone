import { ChevronLeftIcon } from "lucide-react";
import Link from "next/link";

/** The bar's title on a page opened from a list: the way back to that list. */
export function Crumb({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="-ms-step-1 inline-flex h-control items-center gap-step-1 rounded-md pe-step-2 ps-step-1 align-middle font-normal text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <ChevronLeftIcon aria-hidden="true" className="size-4" strokeWidth={1.5} />
      {children}
    </Link>
  );
}
