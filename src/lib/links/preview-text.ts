// Finding the links in what a writer typed. Shared by the page, which shows
// each as a card, and the server, which reads their titles (preview.ts).

/** The web addresses in a piece of text, once each, in the order they appear. */
export function urlsIn(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/\bhttps?:\/\/[^\s<>"'`]+/gi)) {
    let url = match[0];
    // Punctuation that ends a sentence, and a closing bracket with no opening
    // one in the address, belong to the text around it.
    for (;;) {
      const last = url.at(-1);
      if (last && ".,;:!?'\"".includes(last)) url = url.slice(0, -1);
      else if (last === ")" && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) url = url.slice(0, -1);
      else break;
    }
    if (URL.canParse(url) && new URL(url).hostname) found.add(url);
  }
  return [...found];
}
