import type { Metadata } from "next";

import { NoTagPane } from "@/components/tags/tag-pane";

export const metadata: Metadata = { title: "Tags · Hone" };

/** No tag picked yet. The list itself is the layout's; a phone shows only that. */
export default function TagsPage() {
  return <NoTagPane />;
}
