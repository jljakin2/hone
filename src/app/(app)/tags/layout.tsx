import { TagsFrame } from "@/components/tags/tags-frame";

export default function TagsLayout({ children }: LayoutProps<"/tags">) {
  return <TagsFrame>{children}</TagsFrame>;
}
