// "What can I cook?" (#249, #593): the small helpers for what the own AI answers: a text cut to a length and the names of
// an answer as plain text. The prompt and the check of the answer are in src/cookAi.ts.

/** The text cut to `max` characters, never ending on half of a surrogate pair. */
export const cut = (text: string, max: number) => text.slice(0, max).replace(/[\ud800-\udbff]$/, "");

const MAX_NAME = 40;
/** The longest title of an idea. */
export const MAX_TITLE = 80;

/** One text of an answer as plain text: no markup, no control characters, one line, at most `max` characters; empty if nothing is left. */
export function cleanName(x: unknown, max = MAX_NAME): string {
  if (typeof x !== "string") return "";
  return cut(
    x
      .replace(/[\p{Cc}\p{Cf}<>[\]{}`*_#|\\]/gu, " ")
      .replace(/\s+/g, " ")
      .trim(),
    max,
  ).trim();
}

/** The names of a list of an answer: plain, at least two characters, each once (any case), at most `limit`. */
export function uniqueNames(x: unknown, limit: number): string[] {
  if (!Array.isArray(x)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of x) {
    const name = cleanName(v);
    const key = name.toLowerCase();
    if (name.length < 2 || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.slice(0, limit);
}
