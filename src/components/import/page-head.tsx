/**
 * The top of the import page and of the export page: its name, and one line
 * on what will happen. The frame draws the same head while the session is
 * read, so the words under it never move.
 */
export function PageHead({
  id,
  ref,
  title,
  children,
}: {
  id?: string;
  /** Given where the page moves the keyboard to its name as its state changes. */
  ref?: React.Ref<HTMLHeadingElement>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-step-1">
      <h1 id={id} ref={ref} tabIndex={ref ? -1 : undefined} className="text-title text-balance outline-none">
        {title}
      </h1>
      <p className="text-body text-pretty text-muted-foreground">{children}</p>
    </div>
  );
}

export const importTitle = "Import a vault";
export const importLine = "Bring in a folder of Markdown files, such as an Obsidian vault. Nothing is saved until you confirm.";

export const exportTitle = "Export a vault";
export const exportLine = "Take your sources, primitives and captures out as one folder of Markdown files that opens as an Obsidian vault.";
