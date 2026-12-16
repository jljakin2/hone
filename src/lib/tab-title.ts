// About what a browser tab shows before the rest is cut off.
const longest = 48;

/** A tab's title: the name of what is open, cut short at a word if long, then where it sits, then Hone. */
export function tabTitle(name: string, ...where: string[]): string {
  let shown = name.trim();
  if (shown.length > longest) {
    const cut = shown.slice(0, longest - 1);
    const space = cut.lastIndexOf(" ");
    shown = `${(space > longest / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}…`;
  }
  return [shown, ...where, "Hone"].join(" · ");
}
