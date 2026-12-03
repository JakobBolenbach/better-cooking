// Notes in a list name that are no part of what is bought: a clause with a verb or a function word ("Menge nicht angegeben"), an amount
// note ("10 bis 15 g", "ggf. 10 ml mehr"), a source note ("laut Quelle besser", "Original: ...") and a place note ("aus dem Kühlregal").
// `split` (src/ingredientTail.ts) drops them before the comma parts and brackets are read as kinds, so none of their words becomes a
// word every product title must have. A product the source names ("in der Quelle Sonnenblumenöl") is kept as "laut Quelle Sonnenblumenöl":
// an alternative that is tried first (src/buyName.ts). Pure, tested in tests/ingredientNotes.test.ts.

/** The marker written for a product a source names; one of ALTERNATIVE_WORDS (src/ingredientWords.ts). */
export const SOURCE_MARKER = "laut Quelle";

const wordSet = (list: string[]): Set<string> => new Set(list);

/** Words that make a clause a note on the recipe or the amount, not a description of the product. */
const NOTE_WORDS = wordSet([
  ...["quelle", "quellen", "original", "autor", "autoren", "source", "genannt", "schritten", "schritt", "steps"],
  ...[
    "ist",
    "sind",
    "war",
    "wird",
    "werden",
    "nahmen",
    "nehmen",
    "raten",
    "besser",
    "entspricht",
    "anpassen",
    "angepasst",
  ],
  ...[
    "angegeben",
    "angabe",
    "menge",
    "ggf",
    "evtl",
    "etwa",
    "ca",
    "ungefähr",
    "optional",
    "gehäuft",
    "gehäufte",
    "gestrichen",
  ],
  ...["is", "are", "was", "about", "approx", "see", "note", "amount", "depending"],
]);
/** "10 bis 15 g", "10 ml mehr": a number with one of these is an amount note. */
const RANGE_WORDS = wordSet(["bis", "mehr", "weniger", "to", "more", "less"]);

const wordsOf = (clause: string): string[] => clause.toLowerCase().match(/[\p{L}]+/gu) ?? [];

/** The product a source clause starts with ("in der Quelle Sonnenblumenöl", "laut Quelle: Schlagsahne"): one capitalised word. */
const SOURCE_PRODUCT = /^(?:in\s+der\s+|laut\s+|der\s+)?quelle:?\s+(\p{Lu}[\p{L}-]*)$/iu;

/** The product a clause names as written in the source, as long as it is one capitalised word that is no note word. */
export function sourceProduct(clause: string): string | undefined {
  const product = SOURCE_PRODUCT.exec(clause.trim())?.[1];
  // The capital letter is part of the rule (a noun); the flag of the pattern only makes the lead words case-free.
  if (!product || !/^\p{Lu}/u.test(product)) return undefined;
  return wordsOf(product).some((w) => NOTE_WORDS.has(w)) ? undefined : product;
}

/** Is this one clause (no comma, no semicolon) a note on the recipe or the amount? A negation alone ("nicht mehlig") is a kind and stays. */
export function isNoteClause(clause: string): boolean {
  const ws = wordsOf(clause);
  if (ws.some((w) => NOTE_WORDS.has(w))) return true;
  return /\d/.test(clause) && ws.some((w) => RANGE_WORDS.has(w));
}

/** The text without its note clauses; a clause that names a product of the source becomes "laut Quelle X". Commas inside numbers stay. */
export function withoutNotes(text: string): string {
  const out: string[] = [];
  for (const clause of text.split(/\s*[;,](?!\d)\s*/)) {
    const c = clause.trim();
    if (!c) continue;
    const product = sourceProduct(c);
    if (product) out.push(`${SOURCE_MARKER} ${product}`);
    else if (!isNoteClause(c)) out.push(c);
  }
  return out.join(", ");
}

/** "aus dem Kühlregal", "im Kühlschrank-Regal", "von der Kühltheke": a shelf of a store; nothing is told about the product. */
const CHILLED_PLACE = /\b(?:aus|von|im|vom)\s+(?:dem\s+|der\s+)?Kühl(?:regal|theke|schrank|fach)\w*/giu;
/** The frozen shelf: the word "TK" stays, so frozen is not mixed with fresh. */
const FROZEN_PLACE = /\b(?:aus|von|im|vom)\s+(?:dem\s+|der\s+)?(?:Tiefkühl|Gefrier)\w*/giu;

/** The text without the place of the shelf ("Gnocchi aus dem Kühlregal" → "Gnocchi"); the frozen shelf becomes "TK". */
export const withoutPlaceNote = (text: string): string =>
  text.replace(FROZEN_PLACE, " TK ").replace(CHILLED_PLACE, " ");
