import { SharedDeletes } from "@/components/library/shared-deletes";
import { TagsFrame } from "@/components/tags/tags-frame";

/** Holds what offers to undo a tag merged or deleted from here, and a note. */
export default function HealthLayout({ children }: LayoutProps<"/health">) {
  return (
    <TagsFrame>
      <SharedDeletes>{children}</SharedDeletes>
    </TagsFrame>
  );
}
