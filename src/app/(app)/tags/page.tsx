import type { Metadata } from "next";

import { ListEmpty } from "@/components/shell/list-empty";

export const metadata: Metadata = { title: "Tags · Hone" };

/** No tag picked yet. The list itself is the layout's; a phone shows only that. */
export default function TagsPage() {
  return (
    <div className="p-step-5">
      <ListEmpty>Pick a tag to see what it is on.</ListEmpty>
    </div>
  );
}
