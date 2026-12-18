import { Language, defineLanguageFacet, languageDataProp } from "@codemirror/language";
import { GFM, parser } from "@lezer/markdown";

const data = defineLanguageFacet();

/**
 * Markdown as GitHub and Obsidian read it: CommonMark with tasks, tables,
 * strikethrough and bare addresses. Built on the Lezer parser alone, because
 * CodeMirror's own Markdown package also brings an HTML and a JavaScript
 * language for code blocks, which the notes never colour.
 */
export const markdownLanguage = new Language(
  data,
  parser.configure([GFM, { props: [languageDataProp.add({ Document: data })] }]),
  [],
  "markdown",
);
