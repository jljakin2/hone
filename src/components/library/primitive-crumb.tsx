"use client";

import { useSearchParams } from "next/navigation";

import { Crumb } from "@/components/shell/crumb";
import { notLinked } from "@/lib/notes/note-input";

/** The way back from a primitive: to Primitives, or to "Not linked yet" where it was opened from there. The bar is in a layout, which is not told the address. */
export function PrimitiveCrumb({ title, follow }: { title: string; follow: string }) {
  const list = useSearchParams().get("from") === notLinked.from ? notLinked : { href: "/notecards", label: "Primitives" };
  return (
    <Crumb onPage href={list.href} title={title} follow={follow}>
      {list.label}
    </Crumb>
  );
}
