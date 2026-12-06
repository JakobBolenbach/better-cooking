// "Salz und Pfeffer" is two things to buy (#362, part of #352). A buy-name alternative cannot do it: the second name is only tried
// when the first finds nothing, so the line would be priced with one of the two. The split belongs where the list lines are built.
// It is deliberate and narrow: a line is split only when every piece is a plain noun of the basics (seasonings, fats, a few more),
// so a compound or a fixed pair ("Frucht und Nuss Mischung", "rote und gelbe Paprika") never is. It is narrower than the split of
// cook-from-home (src/cookFromHome.ts), which only separates what is at home or not: a wrong split there costs a tick, here it
// puts a wrong item and amount on the list. Pure, tests in tests/splitAnd.test.ts.

import { BASIC_NAMES, INGREDIENT_NOTE_WORDS, WATER_NAMES } from "./ingredientWords";
import { splitQuantity } from "./quantities";

const WATER = new Set(WATER_NAMES.map((w) => w.toLowerCase()));

/** Nouns that stand alone on a list line and are bought apart ("Salz und Pfeffer"): the basics, without water (it is never bought), and a few more. */
const NOUNS = new Set([
  ...BASIC_NAMES.map((n) => n.toLowerCase()).filter((n) => !WATER.has(n)),
  ...["zucker", "zimt", "muskat", "knoblauch", "ingwer", "essig", "butter", "mehl", "honig"],
  ...["sugar", "cinnamon", "nutmeg", "garlic", "ginger", "vinegar", "flour", "honey"],
]);

/** What may stand behind the last noun and belongs to every piece ("Salz und Pfeffer nach Geschmack", also after a comma). */
const NOTE_TAIL = new RegExp(String.raw`(?:\s*,\s*|\s+)(${INGREDIENT_NOTE_WORDS})\.?$`, "iu");

const SEPARATOR = /\s*,\s*|\s+(?:und|and|&)\s+/iu;

/** Small units: an amount in them in front of "X und Y" is read as an amount of each ("1 TL Salz und Pfeffer"). */
const SEASONING_UNITS = new Set(
  ["prise", "prisen", "messerspitze", "messerspitzen", "msp", "tl", "el", "teelöffel", "esslöffel"].concat([
    "tsp",
    "tbsp",
    "teaspoon",
    "teaspoons",
    "tablespoon",
    "tablespoons",
    "pinch",
    "pinches",
  ]),
);

/** "je" / "each" in front of the amount: it says the amount is for every piece. */
const EACH = /^(?:je|each)\s+/iu;

/**
 * The lines a recipe line stands for: the line itself, or one line per noun for "Salz und Pfeffer", "Salz, Pfeffer und
 * Zucker", "1 TL Salz und Pfeffer". A tail of use ("nach Geschmack", also "..., nach Geschmack") is repeated on each line.
 * An amount is copied to every line only where it reads as one of each: after "je" ("je 1 TL Salz und Pfeffer": the "je" is
 * dropped) or in a small unit (Prise, TL, EL). "200 g Butter und Zucker" is unclear (200 g of both, or together?) and stays one
 * line, as does any amount in another unit. Anything else, also a noun with a word before or after it, stays one line.
 */
export function splitAnd(line: string): string[] {
  const each = EACH.test(line.trim());
  const text = line.trim().replace(EACH, "");
  const { rest, unit } = splitQuantity(text);
  if (!text.endsWith(rest)) return [line];
  const prefix = text.slice(0, text.length - rest.length);
  if (prefix && !each && !SEASONING_UNITS.has((unit ?? "").toLowerCase())) return [line];
  const note = NOTE_TAIL.exec(rest);
  const tail = note ? ` ${note[1]}` : "";
  const pieces = (note ? rest.slice(0, note.index) : rest).split(SEPARATOR);
  if (pieces.length < 2 || !pieces.every((p) => NOUNS.has(p.trim().toLowerCase()))) return [line];
  return pieces.map((p) => `${prefix}${p.trim()}${tail}`);
}
