// The one rule for the start of a line of text (issue #131): what would be read as something else at the start of a
// Markdown line is escaped with a backslash, and the reader takes exactly that backslash off again. Used for imported
// text (`defuse`, below; re-exported by src/recipeNote.ts), for text typed in the recipe editor (`safeText`) and by the reader
// (`unescapeLead` in src/parse.ts), so every view shows the text as it was written. Pure, tested in
// tests/sectionDiff.test.ts and tests/schemaorg.test.ts.

/**
 * Starts that are no plain text: heading, quote, table, code fence, list markers, rules (`-`, `--`, `---`, `===`),
 * a number with a dot, a task-list box, an embed.
 */
export const LINE_START = /^(#|>|\||`|~|=|-|\+|\*|\d+[.)](\s|$)|\[[ xX/-]\](\s|$)|!\[\[)/;

/** `t` with a backslash in front if its start would be read as something else. */
export const escapeStart = (t: string): string => (LINE_START.test(t) ? `\\${t}` : t);

/** Exactly the reverse of `escapeStart`: a backslash in front of such a start is taken off. */
export const unescapeLead = (s: string): string => (s.startsWith("\\") && LINE_START.test(s.slice(1)) ? s.slice(1) : s);

/**
 * "Zutaten:" / "Ingredients:" after a list marker in the middle of a line ("Rühren. - Zutaten: Mehl") is the line under a step
 * (ADR 0009) for a version that joins it into the text and could be taken for it again: an invisible character in front of the
 * colon keeps it text.
 */
export const noStepList = (s: string): string => s.replace(/(\s[-*]\s+(?:Zutaten|Ingredients))(\s*:)/gi, "$1\u200b$2");

/** One line: line breaks and tabs become a space, no space at the ends. */
export const oneLine = (s: string | undefined): string => (s ?? "").replace(/\s*[\r\n\t\u2028\u2029]+\s*/g, " ").trim();

/** Typed text as one safe line. Inline Markdown stays. */
export const safeText = (s: string): string => escapeStart(noStepList(oneLine(s)));

/** One line without control characters and bidirectional marks (they can hide or reorder text). Zero-width spaces stay: `defuseInline` writes them, so a defused text reads back as it was written. */
export function plainLine(s: string): string {
  let out = "";
  for (const ch of oneLine(s)) {
    const c = ch.codePointAt(0) ?? 0;
    const hidden =
      c < 0x20 ||
      (c >= 0x7f && c <= 0x9f) ||
      c === 0x61c ||
      c === 0x200e ||
      c === 0x200f ||
      (c >= 0x202a && c <= 0x202e) ||
      (c >= 0x2066 && c <= 0x2069);
    if (!hidden) out += ch;
  }
  return out;
}

/** A group or step title: one line, no `*` (it is written in bold) and no colon at the end (all of them: "Prep::" must not turn into "::" with the colon the writer adds), no space at either end (removing a `*` can leave one: a bold start followed by a space is no bold). */
export const cleanTitle = (s: string): string =>
  oneLine(s)
    .replace(/\*/g, "")
    .replace(/[\s:]+$/, "")
    .trim();

/** An ingredient or tip as one entry: one line, a typed list marker or checkbox at its start taken off. */
export const cleanItem = (s: string | undefined): string =>
  oneLine(s)
    .replace(/^([-*•]\s+)?(\[[ xX/-]\]\s+)?/, "")
    .trim();

/**
 * The reverse of the backtick escape in `defuseInline`: a backtick behind an odd number of backslashes (2n+1) is text behind n
 * backslashes. A backtick behind an even number was not written by `defuseInline` and stays as it is.
 */
export const unescapeTicks = (s: string): string =>
  s.replace(/(\\+)`/g, (m, b: string) => (b.length % 2 === 1 ? `${b.slice(0, (b.length - 1) / 2)}\`` : m));

/**
 * An item of a written ingredient list as the editor shows it: a start escaped by `escapeStart` is taken off, but a tick escape
 * written by `defuseInline` stays. The writer of the list does not escape ticks again, so reading and writing never change
 * a backtick (an escape taken off would make inline code active).
 */
export const readItem = (s: string): string => (s.startsWith("\\`") ? s : unescapeLead(s));

/** Text from the page as harmless inline text: no embeds, wikilinks, HTML. Block markers at the start stay (see `defuse`). */
export function defuseInline(s: string): string {
  const t = s
    .replace(/\s*[\r\n\t\u2028\u2029]+\s*/g, " ")
    .replace(/\[\[/g, "[​[")
    .replace(/\]\]/g, "]​]")
    // No Markdown links (they could point to obsidian:// or javascript:) and no inline code (Dataview queries).
    .replace(/\]\(/g, "]\\(")
    .replace(/(\\*)`/g, (_m, b: string) => `${b}${b}\\\``)
    // Addresses that trigger actions (obsidian://, javascript: …) stay text, even where Obsidian would link them.
    .replace(/\b(obsidian|javascript|vbscript|data|file):/gi, "$1\u200b:")
    // No Dataview inline fields (`key:: value`, also in [] and ()) and no Obsidian comments (`%% … %%`).
    .replace(/::/g, ":\u200b:")
    .replace(/%%/g, "%\u200b%")
    // No "<" right before a letter (HTML tag) or "%" (Templater command).
    .replace(/<(?=[a-z!/?%])/gi, "< ")
    .trim();
  return noStepList(t);
}

/** `s` cut to at most `max` UTF-16 units without ending on half of a surrogate pair. */
export const cutText = (s: string, max: number): string => s.slice(0, max).replace(/[\ud800-\udbff]$/, "");

/** `defuseInline` for a whole line: at its start these characters would begin a heading, quote, list, table or code. */
export const defuse = (s: string): string => escapeStart(defuseInline(s));
