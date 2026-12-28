import { HealthDeletes } from "@/components/health/group-rows";
import { TagsFrame } from "@/components/tags/tags-frame";

/** Holds what offers to undo a tag merged or deleted from here, and a note. */
export default function HealthLayout({ children }: LayoutProps<"/health">) {
  return (
    <TagsFrame>
      <HealthDeletes>{children}</HealthDeletes>
    </TagsFrame>
  );
}
