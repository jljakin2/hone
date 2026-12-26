"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Crumb } from "@/components/shell/crumb";
import { PageBar, PageBody } from "@/components/shell/page";
import { buttonVariants } from "@/components/ui/button";

// What the address was for, read from its first part: what to call it, and the list it would have been in.
const places: { under: string; what: string; back: string; href: string }[] = [
  { under: "/notes/", what: "primitive", back: "Primitives", href: "/notecards" },
  { under: "/pieces/", what: "atomic essay", back: "Atomic Essays", href: "/essays" },
  { under: "/tags/", what: "tag", back: "Tags", href: "/tags" },
];

/**
 * Nothing is at this address: said inside the app, under its bar, with the
 * way back to the list the thing would have been in. A thing that was deleted,
 * one that never was and one that is another writer's all get this page,
 * word for word, so it never says which.
 */
export function NotHere() {
  const pathname = usePathname();
  const place = places.find((one) => pathname.startsWith(one.under));
  return (
    <>
      <PageBar type="document" heading={false} title={place ? <Crumb href={place.href}>{place.back}</Crumb> : ""} />
      <PageBody type="document">
        <div data-slot="not-here" className="flex flex-col items-start gap-step-3">
          <div className="flex flex-col gap-step-1">
            <h1 className="text-title text-balance">This {place?.what ?? "page"} is not here</h1>
            <p className="text-body text-pretty text-muted-foreground">It may have been deleted, or the link may be wrong.</p>
          </div>
          <Link href={place?.href ?? "/"} className={buttonVariants({ size: "tap" })}>
            {place ? `Back to ${place.back}` : "Go to Home"}
          </Link>
        </div>
      </PageBody>
    </>
  );
}
