import { syntaxTree } from "@codemirror/language";
import { Facet, StateEffect, StateField, type EditorState, type Extension, type Range } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import type { SyntaxNode, Tree } from "@lezer/common";

import { embedsMax, readImageLink, readWikiEmbed, type Embed, type EmbedFile, type OpenedEmbeds } from "@/lib/vault/embeds";
import { size } from "@/lib/vault/files";

import { knownEmbeds, rememberEmbeds, signedBy } from "./embed-cache";
import { editorFocused } from "./live-preview";

/** A file found in Hone that can be shown: one with an address. */
type Shown = Extract<EmbedFile, { url: string }>;

/**
 * Where a field's embedded files come from: `scope` names the note they are
 * found from, `resolve` finds the targets given, leaving out those not in
 * Hone, and `opened` is what the page found as it opened the note.
 */
export type EmbedSource = { scope: string; resolve(targets: string[]): Promise<EmbedFile[]>; opened?: OpenedEmbeds | null };

/** An embed in the text, and the line it sits on. */
export type PlacedEmbed = Embed & { from: number; to: number; lineFrom: number; lineTo: number };

/** How long after the last key a new embed is looked for. */
export const lookPause = 400;
/** Addresses are signed for an hour; they are renewed before then. */
export const renewAfter = 50 * 60 * 1000;

const source = Facet.define<EmbedSource, EmbedSource | null>({ combine: (values) => values[0] ?? null });

/** What each target turned out to be: a file, or null for one not in Hone. */
type Found = Map<string, EmbedFile | null>;

export const foundEffect = StateEffect.define<Map<string, EmbedFile | null>>();

const code = new Set(["FencedCode", "CodeBlock", "InlineCode", "CodeText", "HTMLBlock", "CommentBlock"]);

function inside(node: SyntaxNode | null, names: Set<string>): boolean {
  for (let at = node; at; at = at.parent) if (names.has(at.name)) return true;
  return false;
}

function imageAt(tree: Tree, pos: number): SyntaxNode | null {
  for (let at: SyntaxNode | null = tree.resolveInner(pos, 1); at; at = at.parent) {
    if (at.name === "Image") return at.from === pos ? at : null;
  }
  return null;
}

/**
 * Every image embed in the parsed part of the text, outside code. The parser
 * reaches the rest of a long note in the background, and the embeds there
 * are found as it does; they are off the screen until then.
 */
export function findEmbeds(state: EditorState): PlacedEmbed[] {
  const tree = syntaxTree(state);
  const text = state.doc.sliceString(0, Math.min(tree.length, state.doc.length));
  const wiki = /!\[\[([^[\]\n]+?)\]\]/y;
  const found: PlacedEmbed[] = [];
  // Each search goes on from the end of the embed before it.
  for (let pos = text.indexOf("!["), next = pos + 2; pos >= 0; pos = text.indexOf("![", next), next = pos + 2) {
    if (inside(tree.resolveInner(pos, 1), code)) continue;
    let embed: Embed | null = null;
    let to = pos;
    wiki.lastIndex = pos;
    const link = wiki.exec(text);
    if (link) {
      embed = readWikiEmbed(link[1]);
      to = pos + link[0].length;
    } else {
      const image = imageAt(tree, pos);
      const url = image?.getChild("URL");
      const close = image?.getChildren("LinkMark")[1];
      if (image && url && close && !text.slice(image.from, image.to).includes("\n")) {
        embed = readImageLink(text.slice(pos + 2, close.from), text.slice(url.from, url.to));
        to = image.to;
      }
    }
    if (!embed) continue;
    const line = state.doc.lineAt(pos);
    found.push({ ...embed, from: pos, to, lineFrom: line.from, lineTo: line.to });
    next = to;
  }
  return found;
}

const nameOf = (target: string) => target.slice(target.lastIndexOf("/") + 1);

/** Puts the cursor at the end of the embed's line, where its text shows. */
function revealOnPress(element: HTMLElement, view: EditorView) {
  element.addEventListener("mousedown", (event) => {
    // A player's controls, a PDF's pages and a link to a file are their own: a press on them leaves the cursor where it was.
    if (event.target instanceof Element && event.target.closest("a, audio, video, iframe")) return;
    event.preventDefault();
    const at = view.posAtDOM(element);
    const embed = view.state.field(embedField).embeds.find((one) => placeOf(one, view.state.doc.length).at === at);
    view.dispatch({ selection: { anchor: embed?.lineTo ?? view.state.doc.lineAt(Math.max(0, at - 1)).to } });
    view.focus();
  });
}

// The reading column is at most this wide; a guess for the height of an image not yet drawn.
const columnGuess = 640;

/** An image, at the width it asks for or its own, never wider than the words, its room kept before it loads. */
export class ImageWidget extends WidgetType {
  constructor(
    readonly file: Shown,
    readonly width: number | null,
    readonly alt: string,
  ) {
    super();
  }
  /** A renewed address is the same image: it is not loaded again. */
  eq(other: ImageWidget) {
    return other.file.id === this.file.id && other.width === this.width && other.alt === this.alt;
  }
  /** How wide it is drawn, in CSS pixels, before the column narrows it. */
  get drawnWidth(): number | null {
    return this.width ?? this.file.width;
  }
  get estimatedHeight() {
    const { width, height } = this.file;
    const drawn = this.drawnWidth;
    if (!width || !height || !drawn) return -1;
    return Math.round((Math.min(drawn, columnGuess) * height) / width);
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-embed";
    const image = document.createElement("img");
    image.className = "cm-embed-image";
    image.alt = this.alt;
    image.decoding = "async";
    const { width, height } = this.file;
    if (width && height) {
      image.width = width;
      image.height = height;
      image.style.aspectRatio = `${width} / ${height}`;
    }
    if (this.drawnWidth) image.style.width = `${this.drawnWidth}px`;
    image.src = this.file.url;
    wrap.append(image);
    revealOnPress(wrap, view);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

/**
 * Swaps a video's or a recording's address for the renewed one, where it is
 * in it and playing or not as it was, so one paused past its address's hour still plays.
 */
function renewSource(media: HTMLMediaElement) {
  const next = media.dataset.next;
  if (!next || next === media.src) return;
  delete media.dataset.next;
  const at = media.currentTime;
  const playing = !media.paused && !media.ended;
  media.src = next;
  if (at) media.addEventListener("loadedmetadata", () => (media.currentTime = at), { once: true });
  if (playing) void media.play().catch(() => {});
}

/** Where each video or recording was, by file id, when its element was taken off the page, so scrolling back finds it there. */
const mediaPlace = new Map<string, number>();

/** Plays from where it was left, and takes a renewed address when it pauses or its old one is turned away. */
function playInPlace(media: HTMLMediaElement, file: Shown) {
  media.controls = true;
  media.preload = "metadata";
  media.addEventListener("pause", () => renewSource(media));
  media.addEventListener("error", () => renewSource(media));
  media.src = file.url;
  const at = mediaPlace.get(file.id);
  if (at) media.addEventListener("loadedmetadata", () => (media.currentTime = at), { once: true });
}

/** A renewed address for the same file: swapped in without drawing the player again. */
function renewInPlace(dom: HTMLElement, url: string) {
  const media = dom.querySelector<HTMLMediaElement>("audio, video");
  if (!media) return false;
  media.dataset.next = url;
  // Playing, it carries on; it takes the new address when it pauses or its old one is turned away.
  if (media.paused || media.error) renewSource(media);
  return true;
}

function keepPlace(dom: HTMLElement, id: string) {
  const media = dom.querySelector<HTMLMediaElement>("audio, video");
  if (media?.currentTime) mediaPlace.set(id, media.currentTime);
}

/**
 * A video, played in place with the browser's own controls, at the width it
 * asks for or its own, never wider than the words; its room kept before it
 * loads, 16:9 where its size is not known.
 */
export class VideoWidget extends WidgetType {
  constructor(
    readonly file: Shown,
    readonly width: number | null,
    readonly alt: string,
  ) {
    super();
  }
  eq(other: VideoWidget) {
    return other.file.id === this.file.id && other.file.url === this.file.url && other.width === this.width && other.alt === this.alt;
  }
  /** A renewed address is the same video: it is swapped in without drawing the video again. */
  updateDOM(dom: HTMLElement, _view: EditorView, from: VideoWidget) {
    if (!(from instanceof VideoWidget) || from.file.id !== this.file.id || from.width !== this.width || from.alt !== this.alt) return false;
    return renewInPlace(dom, this.file.url);
  }
  get ratio(): [number, number] {
    const { width, height } = this.file;
    return width && height ? [width, height] : [16, 9];
  }
  get estimatedHeight() {
    const [width, height] = this.ratio;
    return Math.round((Math.min(this.width ?? this.file.width ?? columnGuess, columnGuess) * height) / width);
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-embed";
    const video = document.createElement("video");
    video.className = "cm-embed-video";
    video.playsInline = true;
    video.setAttribute("aria-label", this.alt);
    const [width, height] = this.ratio;
    video.style.aspectRatio = `${width} / ${height}`;
    const drawn = this.width ?? this.file.width;
    video.style.width = drawn ? `${drawn}px` : "100%";
    playInPlace(video, this.file);
    wrap.append(video);
    revealOnPress(wrap, view);
    return wrap;
  }
  destroy(dom: HTMLElement) {
    keepPlace(dom, this.file.id);
  }
  ignoreEvent() {
    return true;
  }
}

/** A recording, played in place with the browser's own controls, its name beside them. */
export class AudioWidget extends WidgetType {
  constructor(
    readonly file: Shown,
    readonly name: string,
  ) {
    super();
  }
  eq(other: AudioWidget) {
    return other.file.id === this.file.id && other.file.url === this.file.url && other.name === this.name;
  }
  updateDOM(dom: HTMLElement, _view: EditorView, from: AudioWidget) {
    if (!(from instanceof AudioWidget) || from.file.id !== this.file.id || from.name !== this.name) return false;
    return renewInPlace(dom, this.file.url);
  }
  get estimatedHeight() {
    return 62;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-embed cm-embed-audio";
    const audio = document.createElement("audio");
    audio.setAttribute("aria-label", this.name);
    playInPlace(audio, this.file);
    const name = document.createElement("span");
    name.className = "cm-embed-file-meta";
    name.textContent = this.name;
    wrap.append(audio, name);
    revealOnPress(wrap, view);
    return wrap;
  }
  destroy(dom: HTMLElement) {
    keepPlace(dom, this.file.id);
  }
  ignoreEvent() {
    return true;
  }
}

/** Whether pages can be drawn in place: not on a phone, whose browser shows a PDF only on a page of its own. */
const pagesInPlace = () => typeof matchMedia === "function" && !matchMedia("(pointer: coarse)").matches;

/** The pages at the frame's width, with no thumbnails beside them. */
const pagesAddress = (url: string) => `${url}#navpanes=0&view=FitH`;

/**
 * A PDF: a line with its name, which opens it, and its size; on a computer,
 * its pages under that at the text's width, in the browser's own viewer.
 */
export class PdfWidget extends WidgetType {
  constructor(
    readonly file: Shown,
    readonly name: string,
  ) {
    super();
  }
  eq(other: PdfWidget) {
    return other.file.id === this.file.id && other.file.url === this.file.url && other.name === this.name;
  }
  /** A renewed address is the same PDF: the link takes it, and so do pages not loaded yet; pages on show stay as they are. */
  updateDOM(dom: HTMLElement, _view: EditorView, from: PdfWidget) {
    const link = dom.querySelector("a");
    if (!(from instanceof PdfWidget) || !link || from.file.id !== this.file.id || from.name !== this.name) return false;
    link.href = this.file.url;
    const pages = dom.querySelector("iframe");
    if (pages && !pages.dataset.loaded) pages.src = pagesAddress(this.file.url);
    return true;
  }
  get estimatedHeight() {
    return pagesInPlace() ? 30 + Math.round(columnGuess * 1.3) : 30;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-embed cm-embed-pdf";
    const line = document.createElement("div");
    line.className = "cm-embed-file";
    const link = document.createElement("a");
    link.className = "cm-embed-file-link";
    link.href = this.file.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = this.name;
    const bytes = document.createElement("span");
    bytes.className = "cm-embed-file-meta";
    bytes.textContent = size(this.file.bytes);
    line.append(link, bytes);
    wrap.append(line);
    if (pagesInPlace()) {
      const pages = document.createElement("iframe");
      pages.className = "cm-embed-pdf-pages";
      pages.title = this.name;
      pages.loading = "lazy";
      pages.addEventListener("load", () => (pages.dataset.loaded = "true"), { once: true });
      pages.src = pagesAddress(this.file.url);
      wrap.append(pages);
    }
    revealOnPress(wrap, view);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

/** A file the embed names that Hone does not have, or cannot show, said quietly in its place. */
export class MissingWidget extends WidgetType {
  constructor(
    readonly name: string,
    /** In Hone, but a photo the import could not draw. */
    readonly unshown = false,
  ) {
    super();
  }
  eq(other: MissingWidget) {
    return other.name === this.name && other.unshown === this.unshown;
  }
  toDOM(view: EditorView) {
    const line = document.createElement("div");
    line.className = "cm-embed-missing";
    line.textContent = this.unshown ? `${this.name} can’t be shown` : `${this.name} isn’t in Hone`;
    revealOnPress(line, view);
    return line;
  }
  ignoreEvent() {
    return true;
  }
}

/** What is drawn under an embed's line for what it turned out to be. */
function widgetFor(embed: PlacedEmbed, file: EmbedFile | null): WidgetType {
  const name = nameOf(embed.target);
  if (!file) return new MissingWidget(name);
  const alt = embed.alt ?? name;
  switch (file.kind) {
    case "unshown":
      return new MissingWidget(name, true);
    case "video":
      return new VideoWidget(file, embed.width, alt);
    case "audio":
      return new AudioWidget(file, name);
    case "pdf":
      return new PdfWidget(file, name);
    case "image":
      return new ImageWidget(file, embed.width, alt);
  }
}

const hidden = Decoration.replace({});

/**
 * Where an embed's image is drawn: before the next line rather than after
 * its own. CodeMirror 6.44, reading back a key typed on a line that ends in a
 * block widget, loses the line break after it. The last line has no break to lose.
 */
function placeOf(embed: PlacedEmbed, length: number): { at: number; side: number } {
  return embed.lineTo === length ? { at: embed.lineTo, side: 1 } : { at: embed.lineTo + 1, side: -1 };
}

/**
 * Each found embed's image under its line, or a line saying it is not in
 * Hone. Its text is hidden while the cursor is off its line, and shows again
 * with the cursor on it, the image staying where it is under it. An embed not
 * yet looked for shows as typed.
 */
export function embedDecorations(state: EditorState, embeds: PlacedEmbed[], found: Found): DecorationSet {
  const focused = state.field(editorFocused, false) ?? false;
  const ranges = state.selection.ranges;
  const out: Range<Decoration>[] = [];
  for (const embed of embeds) {
    const file = found.get(embed.target);
    if (file === undefined) continue;
    const onLine = focused && ranges.some((range) => range.from <= embed.lineTo && range.to >= embed.lineFrom);
    if (!onLine) out.push(hidden.range(embed.from, embed.to));
    const { at, side } = placeOf(embed, state.doc.length);
    out.push(Decoration.widget({ widget: widgetFor(embed, file), block: true, side }).range(at));
  }
  return Decoration.set(out, true);
}

const kept = new WeakSet<OpenedEmbeds>();

type EmbedState = { embeds: PlacedEmbed[]; found: Found; decorations: DecorationSet };

/**
 * What is already known of this scope's embeds, from the page or an earlier
 * field: files signed recently enough to show, and those not in Hone; and
 * when the first of those files was signed.
 */
function known(scope: string | undefined): { found: Found; oldest: number } {
  const found: Found = new Map();
  const now = Date.now();
  let oldest = now;
  for (const [target, { file, at }] of scope === undefined ? [] : knownEmbeds(scope)) {
    if (!file) found.set(target, null);
    else if (now - at < renewAfter) {
      found.set(target, file);
      oldest = Math.min(oldest, at);
    }
  }
  return { found, oldest };
}

export const embedField = StateField.define<EmbedState>({
  create(state) {
    const embeds = findEmbeds(state);
    const from = state.facet(source);
    // What the page found as it opened the note is kept with the rest, once.
    if (from?.opened && !kept.has(from.opened)) {
      kept.add(from.opened);
      rememberEmbeds(from.scope, from.opened.targets, from.opened.files, signedBy(from.opened.signedAt));
    }
    const { found } = known(from?.scope);
    return { embeds, found, decorations: embedDecorations(state, embeds, found) };
  },
  update(value, tr) {
    let { embeds, found } = value;
    const reparsed = tr.docChanged || syntaxTree(tr.state) !== syntaxTree(tr.startState);
    if (reparsed) embeds = findEmbeds(tr.state);
    const news = tr.effects.filter((effect) => effect.is(foundEffect));
    if (news.length) {
      found = new Map(found);
      for (const effect of news) for (const [target, file] of effect.value as Found) found.set(target, file);
    }
    const focusChanged = tr.state.field(editorFocused, false) !== tr.startState.field(editorFocused, false);
    if (!reparsed && !news.length && !tr.selection && !focusChanged) return value;
    return { embeds, found, decorations: embedDecorations(tr.state, embeds, found) };
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

/** Looks for embeds as they are typed, after a pause, and renews their addresses before they run out. */
const lookup = ViewPlugin.fromClass(
  class {
    asked = new Set<string>();
    typing: ReturnType<typeof setTimeout> | undefined;
    renewing: ReturnType<typeof setTimeout> | undefined;
    gone = false;
    constructor(readonly view: EditorView) {
      // A file said not to be in Hone is asked for again as the field opens, in case it has been brought in since.
      const { embeds, found } = view.state.field(embedField);
      this.look([...new Set(embeds.map((embed) => embed.target))].filter((target) => found.get(target) === null));
      this.look();
      // Addresses known already are renewed when the first of them is due.
      this.renewLater(known(view.state.facet(source)?.scope).oldest + renewAfter - Date.now());
    }
    update(update: ViewUpdate) {
      if (!update.docChanged && syntaxTree(update.state) === syntaxTree(update.startState)) return;
      clearTimeout(this.typing);
      this.typing = setTimeout(() => this.look(), lookPause);
    }
    look(again?: string[]) {
      const from = this.view.state.facet(source);
      if (!from || this.gone) return;
      const { embeds, found } = this.view.state.field(embedField);
      const targets =
        again ?? [...new Set(embeds.map((embed) => embed.target))].filter((target) => !found.has(target) && !this.asked.has(target));
      for (let start = 0; start < targets.length; start += embedsMax) {
        const batch = targets.slice(start, start + embedsMax);
        for (const target of batch) this.asked.add(target);
        from.resolve(batch).then(
          (files) => {
            rememberEmbeds(from.scope, batch, files, Date.now());
            const answer: Found = new Map(batch.map((target) => [target, null]));
            for (const file of files) answer.set(file.target, file);
            for (const target of batch) this.asked.delete(target);
            if (!this.gone) this.view.dispatch({ effects: foundEffect.of(answer) });
          },
          // Looked for again after the next key.
          () => batch.forEach((target) => this.asked.delete(target)),
        );
      }
    }
    renewLater(wait: number) {
      this.renewing = setTimeout(() => {
        const { found } = this.view.state.field(embedField);
        this.look([...found].flatMap(([target, file]) => (file ? [target] : [])));
        this.renewLater(renewAfter);
      }, wait);
    }
    destroy() {
      this.gone = true;
      clearTimeout(this.typing);
      clearTimeout(this.renewing);
    }
  },
);

const theme = EditorView.baseTheme({
  ".cm-embed": { paddingBlock: "0.25em", cursor: "text" },
  ".cm-embed-image": { display: "block", maxWidth: "100%", height: "auto" },
  ".cm-embed-video": { display: "block", maxWidth: "100%", height: "auto", cursor: "default" },
  ".cm-embed-audio": { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: "0.75em", rowGap: "0.25em" },
  ".cm-embed-audio audio": { display: "block", maxWidth: "100%", cursor: "default" },
  ".cm-embed-file": { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "0.75em", paddingBlock: "0.125em" },
  ".cm-embed-file-link": {
    color: "var(--foreground)",
    textDecorationLine: "underline",
    textDecorationColor: "var(--border)",
    textUnderlineOffset: "0.2em",
    overflowWrap: "anywhere",
    cursor: "pointer",
  },
  ".cm-embed-file-link:hover": { textDecorationColor: "currentColor" },
  // A finger needs more than the line: the padding widens what takes the tap, not the line.
  "@media (pointer: coarse)": { ".cm-embed-file-link": { paddingBlock: "0.75em" } },
  ".cm-embed-file-meta": { color: "var(--muted-foreground)", fontSize: "var(--text-sm)", overflowWrap: "anywhere" },
  ".cm-embed-pdf-pages": {
    display: "block",
    width: "100%",
    aspectRatio: "1 / 1.3",
    maxHeight: "80vh",
    marginTop: "0.5em",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-md)",
  },
  ".cm-embed-missing": {
    color: "var(--muted-foreground)",
    fontSize: "var(--text-sm)",
    paddingBlock: "0.125em",
    cursor: "text",
  },
});

/** Shows the images, videos, PDFs and audio a note embeds in place, found through `from`. */
export function embeddedImages(from: EmbedSource): Extension {
  return [source.of(from), embedField, lookup, theme];
}
