import { type IconName, KindIcon } from "@/components/shell/icons";
/** One of home's quieter parts, under its name. `count` is how many it has, or is drawn from, and `end` what acts on it. */
export function Section({
  id,
  title,
  icon,
  count,
  end,
  children,
}: {
  id: string;
  title: string;
  icon: IconName;
  count?: number;
  end?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-step-2">
      <div className="flex h-touch items-center gap-step-2 md:h-heading">
        <div className="me-auto flex min-w-0 items-baseline gap-step-2">
          <KindIcon name={icon} className="self-center" />
          <h2 id={id} className="text-ui font-medium text-balance">
            {title}
          </h2>
          {count ? <span className="text-caption text-muted-foreground tabular-nums">{count.toLocaleString("en-GB")}</span> : null}
        </div>
        {end}
      </div>
      {children}
    </section>
  );
}
