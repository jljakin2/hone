// A paragraph of the piece, as the writer's sentences. Each sentence keeps
// every try the writer wrote at it and the one chosen for the piece; the text
// of the paragraph is the chosen tries joined with the spaces the writer typed.
// Hone finds where sentences start and end, and the writer can correct it.
// Plain data, so the page and its tests share it.

export type Try = { id: string; body: string };

export type Sentence = {
  id: string;
  /** In the order written. The first is what the writer typed. */
  tries: Try[];
  /** The try that is in the piece. */
  chosen: string;
  /** The spaces and line breaks after the sentence, as typed. */
  gap: string;
};

export type Paragraph = {
  /** The sentences in the text, in order. */
  placed: Sentence[];
  /** Sentences with more than one try that left the text. They wait to be put back. */
  taken: Sentence[];
};

export const emptyParagraph: Paragraph = { placed: [], taken: [] };

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });

export function textOf(sentence: Sentence): string {
  return sentence.tries.find((one) => one.id === sentence.chosen)?.body ?? "";
}

export function paragraphText(sentences: Sentence[]): string {
  return sentences.map((sentence) => textOf(sentence) + sentence.gap).join("");
}

/** Where each sentence starts and ends in the text, not counting the space after it. */
export function sentenceRanges(sentences: Sentence[]): { start: number; end: number }[] {
  let at = 0;
  return sentences.map((sentence) => {
    const start = at;
    const end = start + textOf(sentence).length;
    at = end + sentence.gap.length;
    return { start, end };
  });
}

/** The sentence the cursor is in. The space after a sentence belongs to it. */
export function sentenceAt(sentences: Sentence[], caret: number): number {
  const ranges = sentenceRanges(sentences);
  return ranges.findIndex((range, i) => caret >= range.start && caret < (ranges[i + 1]?.start ?? Infinity));
}

type Piece = { text: string; gap: string };

// The spaces that may sit between sentences, as the database allows them. Any
// other space, a non-breaking one say, is part of a sentence.
const trailing = /[ \t\r\n]*$/;

function split(segment: string): Piece {
  const text = segment.replace(trailing, "");
  return { text, gap: segment.slice(text.length) };
}

// The marks that close emphasis, strikethrough or code, as Markdown writes them, and the spaces after them.
const closing = /[*_~`]+(?=[ \t\r\n]|$)[ \t\r\n]*/y;

/**
 * Where sentences start in the text. One ends after the marks that close it,
 * so "**so.**" is one sentence, not "**so." and "**". A mark at the start of
 * a line, such as a list's star, belongs to that line.
 */
function sentenceStarts(text: string): number[] {
  return [...segmenter.segment(text)].map(({ index }) => {
    if (index === 0 || /[ \t\r\n]/.test(text[index - 1])) return index;
    closing.lastIndex = index;
    return closing.test(text) ? closing.lastIndex : index;
  });
}

/**
 * Text cut into sentences, each with the spaces after it. A run of only
 * spaces joins the sentence before it, or the one after if it comes first.
 */
export function segment(text: string): Piece[] {
  return piecesOf(text, sentenceStarts(text).slice(1));
}

/** The text cut at the given places. */
function piecesOf(text: string, cuts: number[]): Piece[] {
  const bounds = [0, ...cuts, text.length];
  const pieces: Piece[] = [];
  let lead = "";
  for (let i = 0; i < bounds.length - 1; i++) {
    const piece = split(lead + text.slice(bounds[i], bounds[i + 1]));
    if (piece.text) {
      pieces.push(piece);
      lead = "";
    } else if (pieces.length) {
      pieces[pieces.length - 1].gap += piece.gap;
    } else {
      lead = piece.gap;
    }
  }
  return pieces;
}

function commonPrefix(a: string, b: string) {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

function commonSuffix(a: string, b: string, limit: number) {
  let n = 0;
  while (n < limit && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

/** Where the text changed: [p, oldEnd) became [p, newEnd). The cursor, if known, settles where. */
function changed(before: string, after: string, caret?: number) {
  if (caret !== undefined) {
    const tail = after.length - caret;
    if (tail >= 0 && tail <= before.length && before.endsWith(after.slice(caret))) {
      const p = Math.min(commonPrefix(before, after), caret, before.length - tail);
      return { p, oldEnd: before.length - tail, newEnd: caret };
    }
  }
  const p = commonPrefix(before, after);
  const tail = commonSuffix(before, after, Math.min(before.length, after.length) - p);
  return { p, oldEnd: before.length - tail, newEnd: after.length - tail };
}

function isBlank(text: string) {
  return /^[ \t\r\n]*$/.test(text);
}

function newSentence(text: string, gap: string, newId: () => string): Sentence {
  const first = { id: newId(), body: text };
  return { id: newId(), tries: [first], chosen: first.id, gap };
}

/** The sentence with this text in it, keeping every other try as it was. */
function withText(sentence: Sentence, text: string, gap: string): Sentence {
  if (textOf(sentence) === text && sentence.gap === gap) return sentence;
  return {
    ...sentence,
    gap,
    tries: sentence.tries.map((one) => (one.id === sentence.chosen ? { ...one, body: text } : one)),
  };
}

// Ends as a sentence does: a full stop, a question or exclamation mark, then any closing marks.
const finished = /[.!?…]["'”’)\]*_]*$/;

const wordsIn = (text: string) => text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
const lettersIn = (text: string) => text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;

// A sentence leaving the text some other way (joined away, left with no words): with other tries it waits, for
// those are not on the page.
function leave(taken: Sentence[], sentence: Sentence) {
  return sentence.tries.length > 1 ? [...taken, sentence] : taken;
}

/**
 * Whether one edit took enough of a sentence that it waits under the
 * paragraph as it stood, to be put back: `gone` is the part of `text` the
 * edit removed. It goes by what was removed, not by how: all of its words,
 * or at least half of it and three words, whatever punctuation or spaces are
 * left, and whether it was deleted, cut or typed over. One rubbed out letter
 * by letter never loses that much at once, and has lost its full stop by the
 * time its last word goes: the writer watched it go, and it is simply gone.
 */
function takenWhole(text: string, gone: string) {
  const all = lettersIn(text) > 0 && lettersIn(gone) === lettersIn(text);
  if (wordsIn(gone) >= 3 && (all || gone.length * 2 >= text.length)) return true;
  return all && finished.test(text.trim()) && (gone.length === text.length || wordsIn(text) >= 2);
}

/** A sentence for new text: one taken out earlier with exactly this text comes back, history and all. */
function arrive(taken: Sentence[], text: string, gap: string, newId: () => string) {
  const back = taken.find((sentence) => textOf(sentence) === text);
  if (back) return { sentence: withText(back, text, gap), taken: taken.filter((one) => one !== back) };
  return { sentence: newSentence(text, gap, newId), taken };
}

/**
 * The paragraph after the writer edited its text. Sentences away from the
 * edit keep their place and their history. Near the edit, Hone finds the
 * sentences again; anywhere else, a split or join the writer made stays.
 */
export function reflow(paragraph: Paragraph, next: string, newId: () => string, caret?: number): Paragraph {
  const old = paragraph.placed;
  const before = paragraphText(old);
  if (before === next) return paragraph;
  const { p, oldEnd, newEnd } = changed(before, next, caret);
  const delta = newEnd - oldEnd;

  const starts: number[] = [];
  let at = 0;
  for (const sentence of old) {
    starts.push(at);
    at += textOf(sentence).length + sentence.gap.length;
  }
  const endOf = (i: number) => starts[i + 1] ?? before.length;

  // The sentences the edit touches, and one more on each side, whose boundary it may move.
  const touched = old.map((_, i) => i).filter((i) => starts[i] <= oldEnd && endOf(i) >= p);
  const first = Math.max(0, (touched[0] ?? old.length) - 1);
  const last = Math.min(old.length - 1, (touched[touched.length - 1] ?? old.length) + 1);
  const from = old.length ? starts[first] : 0;
  const toOld = old.length ? endOf(last) : 0;
  const toNew = toOld + delta;
  const region = next.slice(from, toNew);

  const toNewPlace = (b: number) => (b <= p ? b : b + delta);
  const oldCuts = new Set(
    old
      .slice(first, last)
      .map((_, k) => endOf(first + k))
      .filter((b) => b <= p || b >= oldEnd)
      .map(toNewPlace),
  );
  const found = new Set(sentenceStarts(region).map((start) => from + start));
  // A boundary touches the edit when only spaces lie between them.
  const near = (b: number) =>
    (b >= p && b <= newEnd) || (b > newEnd && isBlank(next.slice(newEnd, b))) || (b < p && isBlank(next.slice(b, p)));
  const cuts = [...new Set([...oldCuts, ...found])]
    .filter((b) => b > from && b < toNew)
    .filter((b) => (near(b) ? found.has(b) : oldCuts.has(b)))
    .sort((a, b) => a - b);

  const pieces = piecesOf(region, cuts.map((b) => b - from));
  // Each old sentence goes with the piece holding a part of it the edit did not touch.
  const pieceStarts: number[] = [];
  let pos = from;
  for (const piece of pieces) {
    pieceStarts.push(pos);
    pos += piece.text.length + piece.gap.length;
  }
  const pieceAt = (place: number) => {
    let index = -1;
    pieceStarts.forEach((start, i) => {
      if (place >= start) index = i;
    });
    return index;
  };
  const owner = new Map<number, Sentence>();
  let taken = paragraph.taken;
  for (let i = first; i <= last && old.length; i++) {
    // Its words, not the space after them: a sentence whose words all went is gone, whatever is left of its space.
    const text = textOf(old[i]);
    const wordsEnd = starts[i] + text.length;
    const cutFrom = Math.min(Math.max(p, starts[i]), wordsEnd) - starts[i];
    const cutTo = Math.max(Math.min(oldEnd, wordsEnd) - starts[i], cutFrom);
    if (takenWhole(text, text.slice(cutFrom, cutTo))) {
      // It waits as it stood before the edit; what the edit left of it is new text, or joins a neighbour.
      taken = [...taken, old[i]];
      continue;
    }
    const anchor = starts[i] < p ? starts[i] : wordsEnd > oldEnd ? wordsEnd - 1 + delta : undefined;
    const piece = anchor === undefined ? -1 : pieceAt(anchor);
    if (piece >= 0 && !owner.has(piece)) owner.set(piece, old[i]);
    else taken = leave(taken, old[i]);
  }

  const middle = pieces.map((piece, i) => {
    const sentence = owner.get(i);
    if (sentence) return withText(sentence, piece.text, piece.gap);
    const arrived = arrive(taken, piece.text, piece.gap, newId);
    taken = arrived.taken;
    return arrived.sentence;
  });
  let placed = [...old.slice(0, old.length ? first : 0), ...middle, ...old.slice(last + 1)];
  // Spaces left alone at the start of the region belong to the sentence before.
  const lead = pieces.length ? "" : region;
  if (lead && first > 0 && placed[first - 1]) {
    placed = placed.map((sentence, i) => (i === first - 1 ? { ...sentence, gap: sentence.gap + lead } : sentence));
  }
  return { placed, taken };
}

// Marks at the start of a sentence that close the one before, and the spaces after them.
const strayClosing = /^([*_~`]+)(?=[ \t\r\n]|$)([ \t\r\n]*)/;

/**
 * The paragraph with each sentence ending after the marks that close it, for
 * one stored before Hone found sentences that way: "This is **so." and "**
 * Then." become "This is **so.**" and "Then.". The text, the ids and every
 * other try stay; a sentence left with no words goes as a deleted one does.
 * The same paragraph when nothing moves.
 */
export function recut(paragraph: Paragraph): Paragraph {
  const placed: Sentence[] = [];
  let taken = paragraph.taken;
  let moved = false;
  for (const sentence of paragraph.placed) {
    const before = placed[placed.length - 1];
    const stray = before && !before.gap ? strayClosing.exec(textOf(sentence)) : null;
    if (!stray) {
      placed.push(sentence);
      continue;
    }
    moved = true;
    const rest = textOf(sentence).slice(stray[0].length);
    placed[placed.length - 1] = withText(before, textOf(before) + stray[1], rest ? stray[2] : stray[2] + sentence.gap);
    if (rest) placed.push(withText(sentence, rest, sentence.gap));
    else taken = leave(taken, sentence);
  }
  return moved ? { placed, taken } : paragraph;
}

/** Joins a sentence with the one after it: the writer says Hone split them wrongly. */
export function joinWithNext(paragraph: Paragraph, index: number): Paragraph {
  const [a, b] = [paragraph.placed[index], paragraph.placed[index + 1]];
  if (!a || !b) return paragraph;
  const joined = withText(a, textOf(a) + a.gap + textOf(b), b.gap);
  return {
    placed: paragraph.placed.flatMap((sentence, i) => (i === index ? [joined] : i === index + 1 ? [] : [sentence])),
    taken: leave(paragraph.taken, b),
  };
}

/** Splits a sentence where the cursor is: the writer says it is two. */
export function splitAt(paragraph: Paragraph, index: number, offset: number, newId: () => string): Paragraph {
  const sentence = paragraph.placed[index];
  if (!sentence) return paragraph;
  const text = textOf(sentence);
  const left = split(text.slice(0, offset));
  const right = text.slice(offset).replace(/^[ \t\r\n]*/, "");
  if (!left.text || !right) return paragraph;
  const gap = text.slice(left.text.length, text.length - right.length);
  const arrived = arrive(paragraph.taken, right, sentence.gap, newId);
  return {
    placed: paragraph.placed.flatMap((one, i) =>
      i === index ? [withText(sentence, left.text, gap), arrived.sentence] : [one],
    ),
    taken: arrived.taken,
  };
}

/** Another try the writer wrote at a sentence. It is not chosen by itself. */
export function addTry(sentence: Sentence, body: string, newId: () => string): Sentence {
  const text = body.trim();
  if (!text) return sentence;
  return { ...sentence, tries: [...sentence.tries, { id: newId(), body: text }] };
}

export function chooseTry(sentence: Sentence, tryId: string): Sentence {
  if (!sentence.tries.some((one) => one.id === tryId)) return sentence;
  return { ...sentence, chosen: tryId };
}

/** Puts a taken-out sentence back after the sentence given, or at the end, with all its tries. */
export function putBack(paragraph: Paragraph, sentenceId: string, after?: number): Paragraph {
  const sentence = paragraph.taken.find((one) => one.id === sentenceId);
  if (!sentence) return paragraph;
  const placed = [...paragraph.placed];
  const at = after === undefined || after >= placed.length - 1 ? placed.length : after + 1;
  const last = at === placed.length;
  if (last && placed.length && !placed[at - 1].gap) placed[at - 1] = { ...placed[at - 1], gap: " " };
  placed.splice(at, 0, { ...sentence, gap: last ? "" : sentence.gap || " " });
  return { placed, taken: paragraph.taken.filter((one) => one !== sentence) };
}

/**
 * The paragraph with what one delete took out back where it stood, for an
 * Undo pressed after the paragraph has changed since: `before` is the
 * paragraph as that delete found it, `order` the sentences as they stood
 * before any delete still on offer, so two taken back in either order end
 * in their old order. Each goes after the nearest sentence that stood before
 * it and is in the text now, and the spaces between two that were neighbours
 * then and are again are the spaces of then.
 */
export function takeBack(now: Paragraph, before: Paragraph, ids: string[], order = before.placed.map((one) => one.id)): Paragraph {
  let all = now;
  const then = before.placed.map((one) => one.id);
  for (const id of then) {
    if (!ids.includes(id) || !all.taken.some((one) => one.id === id)) continue;
    const stood = order.includes(id) ? order : then;
    const placed = all.placed.map((one) => one.id);
    let after = -1;
    for (let i = stood.indexOf(id) - 1; i >= 0 && after < 0; i--) after = placed.indexOf(stood[i]);
    all = putBack(all, id, after);
  }
  if (all === now) return now;
  const placed = all.placed.map((one, i) => {
    const was = before.placed.findIndex((old) => old.id === one.id);
    if (was < 0) return one;
    let same = one;
    // Spaces a delete left at the head of the one after go, now that the one before is back.
    const lead = textOf(one).length - textOf(one).trimStart().length;
    if (lead && was > 0 && before.placed[was - 1].id === all.placed[i - 1]?.id && textOf(before.placed[was]) === textOf(one).trimStart()) {
      same = withText(one, textOf(one).trimStart(), one.gap);
    }
    if (before.placed[was + 1]?.id === all.placed[i + 1]?.id && before.placed[was].gap !== same.gap) same = { ...same, gap: before.placed[was].gap };
    return same;
  });
  return { placed, taken: all.taken };
}
