import { sourceSectionOf, withoutLinks } from "./parse";

// A file from the owner's vault opens with lines that are not its words: the
// day it was written, a "Tags:" line, a "Source:" line and a heading that
// repeats the file's name; and it may close with a "Source" section of one
// line. Hone shows each of those where it belongs (the date, the tags, the
// source, the title), so the page shows only the words. The stored text is
// never changed by reading it: it is cut in three, the middle is what the
// writer sees and edits, and the three joined again are the text, byte for
// byte, until the writer types.

export type Scaffold = {
  /** The opening lines kept out of sight, with the blank lines after them. */
  head: string;
  /** The writer's words. */
  visible: string;
  /** The closing Source section kept out of sight, with the blank lines before it. */
  tail: string;
};

const dateLine = /^(\d{4}-\d{2}-\d{2})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?\s*$/;
// As the import reads them (parse.ts).
const metaLine = /^\W*(Source|Tags):/i;
const heading = /^#\s+(.+?)\s*$/;

/** Letters and digits only, so "What is enough?" is the file "What is enough". */
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

type HeadLine = { is: "date" | "tags" | "source" | "title"; from: number; to: number };

// One tag on a "Tags:" line: [[name]], [[folder/name|#name]] or #name.
const tagEntry = /\[\[([^[\]|]+?)(?:\|([^[\]]*))?\]\]|(?<![\p{L}\p{N}_/-])#([\p{L}\p{N}_/-]+)/gu;

/** A "Tags:" line as a vault writes one: links to tag files or #tags and what separates them, and no other word. */
const isTagsLine = (line: string) => /^[\s,;*]*$/.test(line.replace(metaLine, "").replace(tagEntry, ""));

/**
 * The scaffolding lines a text opens with, in order, and where the words
 * start. Given the kinds of line the note is known to open with, only those
 * are scaffolding, in that order: whatever else the writer has typed at the
 * top since, in whatever form, is their words.
 */
function headOf(body: string, title: string, known?: HeadLine["is"][]): { lines: HeadLine[]; end: number } {
  const lines: HeadLine[] = [];
  const seen = new Set<string>();
  let end = 0;
  let at = 0;
  for (const line of body.split("\n")) {
    const next = Math.min(at + line.length + 1, body.length);
    if (line.trim() !== "") {
      if (known && lines.length === known.length) break;
      const meta = metaLine.exec(line)?.[1].toLowerCase();
      const is: HeadLine["is"] | null =
        dateLine.test(line) && !seen.size
          ? "date"
          : meta === "tags" && isTagsLine(line)
            ? "tags"
            : meta === "source"
              ? "source"
              : // A heading where the note's own is known to be is that heading, whatever the title has become since.
                heading.test(line) && (known ? known[lines.length] === "title" : title.trim() && plain(heading.exec(line)![1]) === plain(title))
                ? "title"
                : null;
      // One line holding both "Source:" and "Tags:" is read by the import, but is not Hone's to rewrite: it stays in view.
      if (is === null || seen.has(is) || (known && known[lines.length] !== is) || (meta && /\b(Source|Tags):/i.test(line.replace(metaLine, "")))) break;
      seen.add(is);
      lines.push({ is, from: at, to: at + line.length });
      end = next;
      if (is === "title") {
        // The blank lines under the heading go with it.
        end += /^(?:[^\S\n]*\n)*/.exec(body.slice(end))![0].length;
        break;
      }
    } else if (lines.length) {
      end = next;
    }
    at += line.length + 1;
    if (at > body.length) break;
  }
  return lines.length ? { lines, end } : { lines, end: 0 };
}

/** What a Source line or section says, as the note keeps it: links as plain words, trimmed. */
export const sourceAsKept = (written: string) => withoutLinks(written).text;

const sourceLineText = (line: string) => line.replace(metaLine, "").replace(/^\**/, "").trim();

const kinds = ["date", "tags", "source", "title"] as const;

function cut(body: string, note: { title: string; source: string | null }, shape: string | null): Scaffold & { shape: string } {
  const [opening, closing] = shape === null ? [null, null] : shape.split("+");
  const known = opening === null ? undefined : opening.split(",").filter((kind): kind is HeadLine["is"] => kinds.some((one) => one === kind));
  const { lines, end } = headOf(body, note.title, known);
  const head = body.slice(0, end);
  const rest = body.slice(end);
  const opens = lines.map((line) => line.is).join(",");

  const sourceLine = lines.find((line) => line.is === "source");
  const saidAbove = sourceLine ? sourceLineText(body.slice(sourceLine.from, sourceLine.to)) : "";
  const section = shape === null || closing === "source" ? sourceSectionOf(rest) : null;
  const closes = section?.closing && !saidAbove;
  // Kept out of sight only while it says what the page says above, so nothing is hidden that is shown nowhere.
  const hides = closes && (section.raw === "" || sourceAsKept(section.raw) === (note.source ?? "").trim());
  // A section the note is known to close with stays known while it is in view.
  const said = `${opens}${shape === null ? (hides ? "+source" : "") : closing === "source" ? "+source" : ""}`;
  if (!section || !hides) return { head, visible: rest, tail: "", shape: said };
  // The blank lines above the section go with it, from the end of the last line of words.
  const start = rest.slice(0, section.start).replace(/\s+$/, "").length;
  return { head, visible: rest.slice(0, start), tail: rest.slice(start), shape: said };
}

/**
 * Cuts a vault file's text into its scaffolding and its words. `shape` is
 * which of its lines were scaffolding when the writer first changed the note
 * in Hone, as `shapeOf` said then: only those are ever kept out of sight, so
 * a line typed since in the same form ("Tags: are a thing I think about", or
 * even "Tags: [[growth]]") is words, and shows. With no shape yet, the text
 * is as the vault wrote it and is read for what it is.
 * A note made in Hone has no scaffolding: pass `fromVault` false.
 */
export function splitScaffold(
  body: string,
  note: { title: string; source: string | null; fromVault: boolean; shape?: string | null },
): Scaffold {
  if (!note.fromVault) return { head: "", visible: body, tail: "" };
  const { head, visible, tail } = cut(body, note, note.shape ?? null);
  return { head, visible, tail };
}

/**
 * A text's own words, for a card or a line in a list: what `splitScaffold`
 * leaves, without a Source section it keeps in view, however many lines that
 * has. The page shows such a section, so nothing on it is hidden from the
 * writer; run into the words of an excerpt it would read as one of them. For
 * the same reason a note made in Hone is read as a vault's file is.
 */
export function wordsOnly(body: string, note: { title: string; source: string | null; shape?: string | null }): string {
  const { visible } = splitScaffold(body, { ...note, fromVault: true });
  const section = sourceSectionOf(visible, Infinity);
  return section ? visible.slice(0, section.start) + visible.slice(section.end) : visible;
}

/** Which lines of a vault file's text are its scaffolding, to keep with the note: "date,tags,title+source", or "" for none. */
export function shapeOf(body: string, note: { title: string; source: string | null }): string {
  return cut(body, note, null).shape;
}

/** Whether this is a shape `shapeOf` gives. */
export const isShape = (value: unknown): value is string =>
  typeof value === "string" && /^(date|tags|source|title)?(,(date|tags|source|title))*([+]source)?$/.test(value);

/** The text again. Unchanged words give back exactly the text that was cut. */
export function joinScaffold({ head, visible, tail }: Scaffold): string {
  if (visible === "") return head + tail;
  const before = head && !head.endsWith("\n") ? "\n" : "";
  const after = tail && !/^\r?\n/.test(tail) && !visible.endsWith("\n") ? "\n\n" : "";
  return head + before + visible + after + tail;
}

/** The day the file says it was written, as YYYY-MM-DD. */
export function scaffoldDate(head: string): string | null {
  return dateLine.exec(head.split("\n", 1)[0])?.[1] ?? null;
}

/** Rewrites one of the hidden opening lines. Every line of a head is scaffolding, so each is known by its form alone. */
function replaceHeadLine(head: string, is: HeadLine["is"], write: (line: string) => string | null): string {
  let from = 0;
  for (const line of head.split("\n")) {
    const meta = metaLine.exec(line)?.[1].toLowerCase();
    const kind = dateLine.test(line) ? "date" : meta === "tags" || meta === "source" ? meta : heading.test(line) ? "title" : null;
    if (kind === is) {
      const next = write(line);
      return next === null ? head : head.slice(0, from) + next + head.slice(from + line.length);
    }
    from += line.length + 1;
  }
  return head;
}

/** The heading that repeats the title follows the title. An empty title leaves it as it is. */
export function withTitle(scaffold: Scaffold, title: string): Scaffold {
  const next = title.replace(/\s+/g, " ").trim();
  if (!next) return scaffold;
  return { ...scaffold, head: replaceHeadLine(scaffold.head, "title", () => `# ${next}`) };
}

function entryName(found: RegExpMatchArray): string {
  const [, target, alias, bare] = found;
  if (bare !== undefined) return bare;
  const shown = alias?.trim().replace(/^#/, "");
  return (shown || target.split("#")[0].split("/").pop()!.replace(/\.md$/i, "")).trim();
}

/** A tag name a [[name|#name]] link can hold. */
const linkable = (name: string) => !/[[\]|#^\n]/.test(name);

/**
 * The "Tags:" line with a tag added, as the vault writes one, or taken off.
 * A text with no such line is left alone, and so is a name a link cannot hold:
 * the export writes those in the frontmatter, as it always has.
 */
export function withTag(scaffold: Scaffold, name: string, on: boolean): Scaffold {
  const tag = name.trim();
  const named = (entry: RegExpMatchArray) => entryName(entry).toLowerCase() === tag.toLowerCase();
  const head = replaceHeadLine(scaffold.head, "tags", (line) => {
    const entries = [...line.matchAll(tagEntry)];
    if (on) {
      if (entries.some(named) || !linkable(tag)) return null;
      const bare = entries.length > 0 && entries.every((entry) => entry[3] !== undefined) && /^[\p{L}\p{N}_/-]+$/u.test(tag);
      const entry = bare ? `#${tag}` : `[[${tag}|#${tag}]]`;
      const last = entries.at(-1);
      if (!last) return `${line.replace(/\s+$/, "")} ${entry}`;
      const end = last.index! + last[0].length;
      const before = entries.at(-2);
      const between = before ? line.slice(before.index! + before[0].length, last.index!) : "";
      return `${line.slice(0, end)}${/^[\s,]+$/.test(between) ? between : ", "}${entry}${line.slice(end)}`;
    }
    let next = line;
    for (;;) {
      const now = [...next.matchAll(tagEntry)];
      const at = now.findIndex(named);
      if (at < 0) break;
      const from = now[at].index!;
      const to = from + now[at][0].length;
      // It goes with the separator after it, or as the last one with the separator before it.
      if (now[at + 1]) next = next.slice(0, from) + next.slice(now[at + 1].index!);
      else if (at > 0) next = next.slice(0, now[at - 1].index! + now[at - 1][0].length) + next.slice(to);
      else next = (next.slice(0, from).replace(/\s+$/, "") + next.slice(to)).replace(/\s+$/, "");
    }
    return next === line ? null : next;
  });
  return { ...scaffold, head };
}

/** A source as the vault would write it: a link to the source's own file where a link can hold its title. */
export function sourceAsWritten(source: string, linked: boolean): string {
  const text = source.replace(/\s+/g, " ").trim();
  return linked && text && !/[[\]|#^/]/.test(text) ? `[[${text}]]` : text;
}

/**
 * The text's own word on its source, rewritten to what the writer chose: the
 * "Source:" line if it has one, else its hidden Source section. A text with
 * neither is left alone, and the export writes the source in the frontmatter.
 */
export function withSource(scaffold: Scaffold, written: string): Scaffold {
  const said = written.replace(/\s*\n\s*/g, " ").trim();
  const head = replaceHeadLine(scaffold.head, "source", (line) => {
    const prefix = /^\W*Source:\**/i.exec(line)![0];
    return said ? `${prefix} ${said}` : prefix;
  });
  if (head !== scaffold.head || scaffold.head.split("\n").some((line) => metaLine.exec(line)?.[1].toLowerCase() === "source")) return { ...scaffold, head };

  const section = scaffold.tail ? sourceSectionOf(scaffold.tail) : null;
  if (!section) return scaffold;
  const { tail } = scaffold;
  if (section.line) return { ...scaffold, tail: tail.slice(0, section.line.from) + said + tail.slice(section.line.to) };
  if (!said) return scaffold;
  // An empty section: the source goes on the line under its heading, a blank one if there is one.
  const headingEnd = tail.indexOf("\n", section.start);
  if (headingEnd < 0) return { ...scaffold, tail: `${tail}\n${said}` };
  const under = tail.slice(headingEnd + 1);
  // A file that ends with the heading's own line break ends with one still.
  return { ...scaffold, tail: `${tail.slice(0, headingEnd + 1)}${said}${under.startsWith("\n") ? "" : "\n"}${under}` };
}
