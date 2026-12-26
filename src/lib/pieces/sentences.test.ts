import { describe, expect, it } from "vitest";

import {
  addTry,
  chooseTry,
  emptyParagraph,
  joinWithNext,
  paragraphText,
  putBack,
  takeBack,
  recut,
  reflow,
  segment,
  sentenceAt,
  sentenceRanges,
  splitAt,
  textOf,
  type Paragraph,
  type Sentence,
} from "./sentences";

/** Ids in the order they are made, so tests can name them. */
function ids() {
  let n = 0;
  return () => `id${++n}`;
}

function typed(text: string, newId = ids()): Paragraph {
  return reflow(emptyParagraph, text, newId);
}

const texts = (paragraph: Paragraph) => paragraph.placed.map(textOf);

describe("segment", () => {
  it("splits text into sentences, each keeping the space after it", () => {
    expect(segment("Mr. Smith came. He sat.")).toEqual([
      { text: "Mr.", gap: " " },
      { text: "Smith came.", gap: " " },
      { text: "He sat.", gap: "" },
    ]);
  });

  it("keeps blank lines with the sentence before them, and drops a paragraph of only spaces", () => {
    expect(segment("A. B.\n\nC")).toEqual([
      { text: "A.", gap: " " },
      { text: "B.", gap: "\n\n" },
      { text: "C", gap: "" },
    ]);
    expect(segment("   ")).toEqual([]);
    expect(segment("\n\nHello")).toEqual([{ text: "\n\nHello", gap: "" }]);
  });

  it("ends a sentence after the Markdown marks that close it, so a bold, italic or code ending stays whole", () => {
    expect(segment("This is **important.** Then more. Is it *so?* Yes. `Code.` Done.")).toEqual([
      { text: "This is **important.**", gap: " " },
      { text: "Then more.", gap: " " },
      { text: "Is it *so?*", gap: " " },
      { text: "Yes.", gap: " " },
      { text: "`Code.`", gap: " " },
      { text: "Done.", gap: "" },
    ]);
    // A list's star at the start of a line is its own mark, not the end of the line before.
    expect(segment("- One.\n* Two.")).toEqual([
      { text: "- One.", gap: "\n" },
      { text: "* Two.", gap: "" },
    ]);
    const newId = ids();
    let paragraph = typed("Keep it **short.", newId);
    paragraph = reflow(paragraph, "Keep it **short.** Then go.", newId);
    expect(texts(paragraph)).toEqual(["Keep it **short.**", "Then go."]);
  });

  it("keeps a non-breaking space with the sentence, since only plain spaces and line breaks sit between", () => {
    expect(segment("Hello.\u00a0World.")).toEqual([
      { text: "Hello.\u00a0", gap: "" },
      { text: "World.", gap: "" },
    ]);
  });
});

describe("reflow", () => {
  it("turns typed text into sentences with one try each, and gives back exactly what was typed", () => {
    const text = "Writing is thinking. Drafts stall without a claim.\n\nPaper first.";
    const paragraph = typed(text);
    expect(texts(paragraph)).toEqual(["Writing is thinking.", "Drafts stall without a claim.", "Paper first."]);
    expect(paragraphText(paragraph.placed)).toBe(text);
    for (const sentence of paragraph.placed) {
      expect(sentence.tries).toHaveLength(1);
      expect(sentence.chosen).toBe(sentence.tries[0].id);
    }
  });

  it("keeps a sentence's id while the writer types inside it or after it", () => {
    const newId = ids();
    let paragraph = typed("H", newId);
    const id = paragraph.placed[0].id;
    for (const next of ["He", "Hel", "Hello.", "Hello. "]) paragraph = reflow(paragraph, next, newId);
    expect(paragraph.placed.map((s) => s.id)).toEqual([id]);

    paragraph = reflow(paragraph, "Hello. W", newId);
    expect(texts(paragraph)).toEqual(["Hello.", "W"]);
    expect(paragraph.placed[0].id).toBe(id);
  });

  it("does not give a sentence's history to a new sentence typed in front of it", () => {
    const newId = ids();
    let paragraph = typed("First. Second.", newId);
    const second = paragraph.placed[1];
    paragraph = { ...paragraph, placed: [paragraph.placed[0], addTry(second, "Second again.", newId)] };

    paragraph = reflow(paragraph, "First. New one. Second.", newId, 16);
    expect(texts(paragraph)).toEqual(["First.", "New one.", "Second."]);
    expect(paragraph.placed[2].id).toBe(second.id);
    expect(paragraph.placed[2].tries).toHaveLength(2);
    expect(paragraph.placed[1].tries).toHaveLength(1);
  });

  it("edits the try in the piece when the writer types in the sentence, and leaves the others", () => {
    const newId = ids();
    let paragraph = typed("A cat sat.", newId);
    const withTry = addTry(paragraph.placed[0], "The cat sat.", newId);
    paragraph = { ...paragraph, placed: [chooseTry(withTry, withTry.tries[1].id)] };

    paragraph = reflow(paragraph, "The cat sat down.", newId);
    expect(paragraph.placed[0].tries.map((t) => t.body)).toEqual(["A cat sat.", "The cat sat down."]);
    expect(textOf(paragraph.placed[0])).toBe("The cat sat down.");
  });

  it("keeps a split the writer fixed when they type elsewhere in the sentence", () => {
    const newId = ids();
    let paragraph = typed("Mr. Smith came.", newId);
    expect(texts(paragraph)).toEqual(["Mr.", "Smith came."]);
    paragraph = joinWithNext(paragraph, 0);
    expect(texts(paragraph)).toEqual(["Mr. Smith came."]);

    paragraph = reflow(paragraph, "Mr. Smith came home.", newId);
    expect(texts(paragraph)).toEqual(["Mr. Smith came home."]);
    // A new sentence typed at the end still splits off.
    paragraph = reflow(paragraph, "Mr. Smith came home. He sat.", newId);
    expect(texts(paragraph)).toEqual(["Mr. Smith came home.", "He sat."]);
  });

  it("splits where a period is typed in the middle of a sentence", () => {
    const newId = ids();
    let paragraph = typed("I went home Then I slept.", newId);
    paragraph = reflow(paragraph, "I went home. Then I slept.", newId);
    expect(texts(paragraph)).toEqual(["I went home.", "Then I slept."]);
  });

  it("splits a pasted paragraph everywhere", () => {
    const newId = ids();
    let paragraph = typed("Start.", newId);
    paragraph = reflow(paragraph, "Start. One. Two. Three.", newId);
    expect(texts(paragraph)).toEqual(["Start.", "One.", "Two.", "Three."]);
  });

  it("takes out a deleted sentence with history and brings it back when its text returns", () => {
    const newId = ids();
    let paragraph = typed("One. Two. Three.", newId);
    const two = addTry(paragraph.placed[1], "Deux.", newId);
    paragraph = { ...paragraph, placed: [paragraph.placed[0], two, paragraph.placed[2]] };

    paragraph = reflow(paragraph, "One. Three.", newId, 5);
    expect(texts(paragraph)).toEqual(["One.", "Three."]);
    expect(paragraph.taken.map((s) => s.id)).toEqual([two.id]);

    // A sentence with only the one try, deleted in one stroke, waits as well.
    const one = paragraph.placed[0];
    paragraph = reflow(paragraph, "Three.", newId, 0);
    expect(paragraph.taken.map((s) => s.id)).toEqual([two.id, one.id]);

    paragraph = reflow(paragraph, "Two. Three.", newId, 5);
    expect(paragraph.placed[0].id).toBe(two.id);
    expect(paragraph.placed[0].tries).toHaveLength(2);
    expect(paragraph.taken.map(textOf)).toEqual(["One."]);
  });

  it("keeps a finished sentence deleted in one stroke wherever it stood and however its spaces were selected", () => {
    const text = "Effort feels like virtue. Refusing feels like loss. But what I refuse is honest.";
    const start = text.indexOf("Refusing");
    const end = start + "Refusing feels like loss.".length;
    // The words alone, the words with the space after, the words with the space before, and the first and last sentence.
    const strokes: [number, number, string][] = [
      [start, end, "Refusing feels like loss."],
      [start, end + 1, "Refusing feels like loss."],
      [start - 1, end, "Refusing feels like loss."],
      [0, "Effort feels like virtue.".length, "Effort feels like virtue."],
      [end, text.length, "But what I refuse is honest."],
      [end + 1, text.length, "But what I refuse is honest."],
    ];
    for (const [from, to, gone] of strokes) {
      const newId = ids();
      const before = typed(text, newId);
      const after = reflow(before, text.slice(0, from) + text.slice(to), newId, from);
      const out = before.placed.find((one) => textOf(one) === gone);
      expect(after.taken, `${from}..${to}`).toEqual([out]);
      // The others keep who they are, and what was taken goes back where it was with its tries.
      const others = before.placed.filter((one) => one !== out).map((one) => one.id);
      expect(after.placed.map((one) => one.id)).toEqual(others);
      const back = putBack(after, out!.id, before.placed.indexOf(out!) - 1);
      expect(back.placed.map((one) => one.id)).toEqual(before.placed.map((one) => one.id));
      expect(back.placed.find((one) => one.id === out!.id)?.tries).toEqual(out!.tries);
      expect(paragraphText(back.placed).trim().replace(/ +/g, " ")).toBe(text);
      expect(back.taken).toEqual([]);
    }
    // Two in a row, in one paragraph: both wait.
    const newId = ids();
    let paragraph = typed(text, newId);
    const [first, second] = paragraph.placed;
    paragraph = reflow(paragraph, text.slice(0, start) + text.slice(end), newId, start);
    paragraph = reflow(paragraph, paragraphText(paragraph.placed).slice("Effort feels like virtue.".length), newId, 0);
    expect(paragraph.taken.map((one) => one.id)).toEqual([second.id, first.id]);
  });

  // The rule is about what one edit removed, not how it was selected: every range of a paragraph, deleted and typed over.
  it("keeps every sentence that one edit takes all the words of, or half of it and three words, for every range of a paragraph", () => {
    const text = "Boredom is the entry fee. The first ten minutes are dull, and then they open. If I pay it, the work begins.";
    const words = (part: string) => part.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
    const letters = (part: string) => part.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
    let kept = 0;
    let putBackWhole = 0;
    for (const typedOver of ["", "x"]) {
      for (let from = 0; from < text.length; from++) {
        for (let to = from + 1; to <= text.length; to++) {
          const newId = ids();
          const before = typed(text, newId);
          expect(before.placed).toHaveLength(3);
          const after = reflow(before, text.slice(0, from) + typedOver + text.slice(to), newId, from + typedOver.length);
          const where = `${from}..${to}${typedOver && " typed over"}`;
          expect(paragraphText(after.placed), where).toBe(text.slice(0, from) + typedOver + text.slice(to));
          let at = 0;
          let onlyWhole = true;
          for (const one of before.placed) {
            const body = textOf(one);
            const gone = body.slice(Math.min(Math.max(from, at), at + body.length) - at, Math.max(Math.min(to, at + body.length), at) - at);
            const all = letters(gone) === letters(body);
            const waits = after.taken.includes(one);
            if (all || (gone.length * 2 >= body.length && words(gone) >= 3)) expect(waits, `${where}: "${body}" lost "${gone}"`).toBe(true);
            if (words(gone) < 3) expect(waits, `${where}: "${body}" lost only "${gone}"`).toBe(false);
            if (waits) kept++;
            // As it stood: the same sentence, its text and tries untouched.
            if (waits) expect(after.taken.find((out) => out.id === one.id)).toBe(one);
            if (waits ? gone !== body : gone.trim() !== "") onlyWhole = false;
            at += body.length + one.gap.length;
          }
          expect(after.taken.every((out) => before.placed.includes(out)), where).toBe(true);
          // Whole sentences and spaces only: put back, each is where it stood and the paragraph reads as it did.
          // (Where the delete ran two of the others into one sentence, they are one now, and only Undo parts them.)
          const others = before.placed.filter((one) => !after.taken.includes(one)).map((one) => one.id);
          const apart = after.placed.length === others.length && after.placed.every((one, i) => one.id === others[i]);
          if (!typedOver && onlyWhole && apart && after.taken.length) {
            const back = takeBack(after, before, after.taken.map((out) => out.id));
            expect(paragraphText(back.placed), where).toBe(text);
            expect(back.placed.map((one) => [one.id, one.tries]), where).toEqual(before.placed.map((one) => [one.id, one.tries]));
            expect(back.taken).toEqual([]);
            putBackWhole++;
          }
        }
      }
    }
    expect(kept).toBeGreaterThan(1000);
    expect(putBackWhole).toBeGreaterThan(10);
  });

  it("lets a sentence rubbed out letter by letter go, from its end or from its start", () => {
    for (const forward of [false, true]) {
      const newId = ids();
      let paragraph = typed("One. Solo one try. Three.", newId);
      let text = paragraphText(paragraph.placed);
      const from = text.indexOf("Solo");
      for (let left = "Solo one try. ".length; left > 0; left--) {
        const next = forward ? text.slice(0, from) + text.slice(from + 1) : text.slice(0, from + left - 1) + text.slice(from + left);
        paragraph = reflow(paragraph, next, newId, forward ? from : from + left - 1);
        text = next;
      }
      expect(text).toBe("One. Three.");
      expect(paragraph.taken).toEqual([]);
    }
  });

  it("takes back two deletes of one paragraph in either order, each sentence to its old place with its tries", () => {
    const text = "Effort feels like virtue. Refusing feels like loss. But what I refuse is honest.";
    const start = text.indexOf("Refusing");
    for (const order of [[0, 1], [1, 0]]) {
      const newId = ids();
      const whole = typed(text, newId);
      const stood = whole.placed.map((one) => one.id);
      // "Refusing feels like loss." by its words alone, then the last sentence.
      const less = reflow(whole, text.slice(0, start) + text.slice(start + 25), newId, start);
      const least = reflow(less, "Effort feels like virtue.", newId, 25);
      expect(least.taken.map((one) => one.id)).toEqual([stood[1], stood[2]]);
      const deletes = [
        { before: whole, ids: [stood[1]] },
        { before: less, ids: [stood[2]] },
      ];
      let back = least;
      for (const which of order) back = takeBack(back, deletes[which].before, deletes[which].ids, stood);
      expect(back.taken).toEqual([]);
      expect(back.placed.map((one) => [one.id, one.tries])).toEqual(whole.placed.map((one) => [one.id, one.tries]));
      expect(paragraphText(back.placed)).toBe(text);
    }
  });

  it("gives back a sentence merged away by a deleted period once the period is typed again", () => {
    const newId = ids();
    let paragraph = typed("One. Two.", newId);
    const two = addTry(paragraph.placed[1], "Deux.", newId);
    paragraph = { ...paragraph, placed: [paragraph.placed[0], two] };

    paragraph = reflow(paragraph, "One Two.", newId, 3);
    expect(texts(paragraph)).toEqual(["One Two."]);
    expect(paragraph.taken.map(textOf)).toEqual(["Two."]);

    paragraph = reflow(paragraph, "One. Two.", newId, 4);
    expect(texts(paragraph)).toEqual(["One.", "Two."]);
    expect(paragraph.placed[1].id).toBe(two.id);
    expect(paragraph.taken).toEqual([]);
  });

  it("returns the same paragraph when nothing changed, and nothing for empty text", () => {
    const paragraph = typed("Same.");
    expect(reflow(paragraph, "Same.", ids())).toBe(paragraph);
    expect(reflow(paragraph, "", ids()).placed).toEqual([]);
  });

  it("keeps the spaces of a paragraph that became blank with the sentence before", () => {
    const newId = ids();
    let paragraph = typed("One.", newId);
    paragraph = reflow(paragraph, "One.\n\n", newId);
    expect(paragraph.placed).toHaveLength(1);
    expect(paragraph.placed[0].gap).toBe("\n\n");
  });
});

describe("fixing a split", () => {
  it("joins a sentence with the next, keeping the first's id and taking out the second's history", () => {
    const newId = ids();
    let paragraph = typed("Mr. Smith came. He sat.", newId);
    const smith = addTry(paragraph.placed[1], "Smith arrived.", newId);
    paragraph = { ...paragraph, placed: [paragraph.placed[0], smith, paragraph.placed[2]] };
    const first = paragraph.placed[0].id;

    paragraph = joinWithNext(paragraph, 0);
    expect(texts(paragraph)).toEqual(["Mr. Smith came.", "He sat."]);
    expect(paragraph.placed[0].id).toBe(first);
    expect(paragraph.taken.map((s) => s.id)).toEqual([smith.id]);
    expect(paragraphText(paragraph.placed)).toBe("Mr. Smith came. He sat.");
  });

  it("does nothing when there is no next sentence", () => {
    const paragraph = typed("Only.");
    expect(joinWithNext(paragraph, 0)).toBe(paragraph);
  });

  it("splits a sentence at the cursor, moving the spaces into the gap", () => {
    const newId = ids();
    let paragraph = typed("I went home then I slept. End.", newId);
    paragraph = joinWithNext(paragraph, 0);
    const id = paragraph.placed[0].id;

    // The cursor sits before "then".
    paragraph = splitAt(paragraph, 0, "I went home ".length, newId);
    expect(texts(paragraph)).toEqual(["I went home", "then I slept. End."]);
    expect(paragraph.placed[0].id).toBe(id);
    expect(paragraph.placed[0].gap).toBe(" ");
    expect(paragraphText(paragraph.placed)).toBe("I went home then I slept. End.");
  });

  it("does not split at either end of a sentence", () => {
    const paragraph = typed("Whole.");
    expect(splitAt(paragraph, 0, 0, ids())).toBe(paragraph);
    expect(splitAt(paragraph, 0, 6, ids())).toBe(paragraph);
  });
});

describe("recut", () => {
  /** A paragraph as it was stored before sentences ended after their closing marks. */
  function oldCut(): Paragraph {
    const one = (id: string, body: string, gap: string, more: string[] = []): Sentence => ({
      id,
      tries: [body, ...more].map((text, i) => ({ id: `${id}-t${i}`, body: text })),
      chosen: `${id}-t0`,
      gap,
    });
    return {
      placed: [
        one("s1", "This is **important.", "", ["This is **key."]),
        one("s2", "** And this follows on.", " "),
        one("s3", "It *ends.", ""),
        one("s4", "*", ""),
      ],
      taken: [],
    };
  }

  it("moves closing marks cut off by the old sentence finder back to the sentence they close, keeping ids and tries", () => {
    const before = oldCut();
    const after = recut(before);
    expect(texts(after)).toEqual(["This is **important.**", "And this follows on.", "It *ends.*"]);
    expect(after.placed.map((one) => one.id)).toEqual(["s1", "s2", "s3"]);
    expect(after.placed[0].tries.map((one) => one.body)).toEqual(["This is **important.**", "This is **key."]);
    expect(after.placed[0].gap).toBe(" ");
    expect(paragraphText(after.placed)).toBe(paragraphText(before.placed));
  });

  it("returns the same paragraph when every sentence is already cut as the finder cuts it", () => {
    const paragraph = typed("This is **important.** And this follows on.");
    expect(recut(paragraph)).toBe(paragraph);
  });

  it("gives a well-formed try for a sentence stored with the old cut", () => {
    const fixed = recut(oldCut());
    const tried = chooseTry(addTry(fixed.placed[0], "This is **vital.**", ids()), "id1");
    const placed = [tried, ...fixed.placed.slice(1)];
    expect(paragraphText(placed)).toBe("This is **vital.** And this follows on. It *ends.*");
  });
});

describe("tries", () => {
  it("adds a try after the others without choosing it, and chooses any try", () => {
    const newId = ids();
    const [sentence] = typed("Draft.", newId).placed;
    const more = addTry(addTry(sentence, "  Second.  ", newId), "Third.", newId);
    expect(more.tries.map((t) => t.body)).toEqual(["Draft.", "Second.", "Third."]);
    expect(more.chosen).toBe(sentence.chosen);

    const chosen = chooseTry(more, more.tries[2].id);
    expect(textOf(chosen)).toBe("Third.");
    expect(chooseTry(chosen, "nope")).toBe(chosen);
    expect(addTry(chosen, "   ", newId)).toBe(chosen);
  });
});

describe("putBack", () => {
  function withTaken(): Paragraph {
    const newId = ids();
    let paragraph = typed("One. Two. Three", newId);
    const two = addTry(paragraph.placed[1], "Deux.", newId);
    paragraph = { ...paragraph, placed: [paragraph.placed[0], two, paragraph.placed[2]] };
    return reflow(paragraph, "One. Three", newId, 5);
  }

  it("puts a taken-out sentence back after the one given, with its tries", () => {
    const paragraph = withTaken();
    const back = putBack(paragraph, paragraph.taken[0].id, 0);
    expect(texts(back)).toEqual(["One.", "Two.", "Three"]);
    expect(back.placed[1].tries).toHaveLength(2);
    expect(back.taken).toEqual([]);
    expect(paragraphText(back.placed)).toBe("One. Two. Three");
  });

  it("puts it at the end, with a space before it", () => {
    const paragraph = withTaken();
    const back = putBack(paragraph, paragraph.taken[0].id);
    expect(paragraphText(back.placed)).toBe("One. Three Two.");
    expect(putBack(paragraph, "nope")).toBe(paragraph);
  });
});

describe("where the cursor is", () => {
  const paragraph = typed("One. Two. Three.");

  it("finds the sentence the cursor is in, counting the space after a sentence as part of it", () => {
    expect(sentenceAt(paragraph.placed, 0)).toBe(0);
    expect(sentenceAt(paragraph.placed, 4)).toBe(0);
    expect(sentenceAt(paragraph.placed, 5)).toBe(1);
    expect(sentenceAt(paragraph.placed, 16)).toBe(2);
    expect(sentenceAt([], 0)).toBe(-1);
  });

  it("gives each sentence's place in the text, without the space after it", () => {
    expect(sentenceRanges(paragraph.placed)).toEqual([
      { start: 0, end: 4 },
      { start: 5, end: 9 },
      { start: 10, end: 16 },
    ]);
  });
});

it("has no sentences in an empty paragraph", () => {
  const none: Sentence[] = [];
  expect(emptyParagraph).toEqual({ placed: none, taken: none });
});
