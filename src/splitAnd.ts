// "Salz und Pfeffer" is two things to buy (#362, part of #352). A buy-name alternative cannot do it: the second name is only tried
// when the first finds nothing, so the line would be priced with one of the two. The split belongs where the list lines are built.
// It is deliberate and narrow: a line is split only when every piece is a plain noun of a short list below (seasonings, fats and
// a few basics), so a compound or a fixed pair ("Frucht und Nuss Mischung", "rote und gelbe Paprika") never is. Pure, tests in
// tests/splitAnd.test.ts.

import { splitQuantity } from "./quantities";

/** Nouns that stand alone on a list line and are bought apart ("Salz und Pfeffer"); lower case, singular, plain. */
const NOUNS = new Set([
  ...["salz", "pfeffer", "zucker", "zimt", "muskat", "knoblauch", "ingwer", "öl", "essig", "butter", "mehl", "honig"],
  ...["salt", "pepper", "sugar", "cinnamon", "nutmeg", "garlic", "ginger", "oil", "vinegar", "flour", "honey"],
]);

/** What may stand behind the last noun and belongs to every piece ("Salz und Pfeffer nach Geschmack"). */
const USE_TAIL = /\s+(?:nach geschmack|zum (?:abschmecken|würzen)|to taste)$/iu;

const SEPARATOR = /\s*,\s*|\s+(?:und|and)\s+/iu;

/**
 * The lines a recipe line stands for: the line itself, or one line per noun for "Salz und Pfeffer", "Salz, Pfeffer und
 * Zucker", "1 TL Salz und Pfeffer" (the amount stands on every line: "1 Prise Salz und Pfeffer" is one pinch of each). A tail of
 * use ("nach Geschmack") is repeated on each line. Anything else, also a noun with a word before or after it, stays one line.
 */
export function splitAnd(line: string): string[] {
  const text = line.trim();
  const rest = splitQuantity(text).rest;
  if (!text.endsWith(rest)) return [line];
  const prefix = text.slice(0, text.length - rest.length);
  const tail = USE_TAIL.exec(rest)?.[0] ?? "";
  const pieces = rest.slice(0, rest.length - tail.length).split(SEPARATOR);
  if (pieces.length < 2 || !pieces.every((p) => NOUNS.has(p.trim().toLowerCase()))) return [line];
  return pieces.map((p) => `${prefix}${p.trim()}${tail}`);
}
