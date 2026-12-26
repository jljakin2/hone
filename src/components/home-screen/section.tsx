/** One of home's quieter parts, under its name. `end` is what acts on it. */
export function Section({ id, title, end, children }: { id: string; title: string; end?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-step-2">
      <div className="flex h-touch items-center gap-step-2 md:h-heading">
        <h2 id={id} className="me-auto text-ui font-medium text-balance">
          {title}
        </h2>
        {end}
      </div>
      {children}
    </section>
  );
}
