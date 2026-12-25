import { cn } from "@/lib/utils";

/**
 * A list with nothing in it, the same on every page: on the list's own left
 * edge, a small icon, one line saying what belongs here, one sentence saying
 * how it gets here, and one way to start.
 */
export function ListEmpty({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon: React.ReactNode;
  title: React.ReactNode;
  /** One sentence. */
  children?: React.ReactNode;
  /** One button or link. */
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-start gap-step-3 py-step-5", className)}>
      <div
        aria-hidden="true"
        className="flex size-control items-center justify-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4 [&_svg]:stroke-[1.5]"
      >
        {icon}
      </div>
      <div className="flex max-w-80 flex-col gap-step-1">
        <p className="text-ui font-medium text-pretty wrap-anywhere">{title}</p>
        {children && <p className="text-ui text-pretty text-muted-foreground">{children}</p>}
      </div>
      {action}
    </div>
  );
}
