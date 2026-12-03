// Notes in a list name that are no part of what is bought: a clause with a verb or a function word ("Menge nicht angegeben"), an amount
// note ("10 bis 15 g", "ggf. 10 ml mehr"), a source note ("laut Quelle besser", "Original: ...") and a place note ("aus dem Kühlregal").
// `split` (src/ingredientTail.ts) drops them before the comma parts and brackets are read as kinds, so none of their words becomes a
// word every product title must have. A product the source names ("in der Quelle Sonnenblumenöl") is kept as "laut Quelle Sonnenblumenöl":
// an alternative that is tried first (src/buyName.ts). Pure, tested in tests/ingredientNotes.test.ts.

import { KIND_CHANGER_WORDS, PRODUCT_WORDS, foldedSet, inSetOrDeclined, normalize } from "./ingredientWords";
import { KIND_WORDS } from "./productMatchWords";

/** The marker written for a product a source names; one of ALTERNATIVE_WORDS (src/ingredientWords.ts). */
export const SOURCE_MARKER = "laut Quelle";

const wordSet = (list: string[]): Set<string> => new Set(list);

/** Words of a part that make another product ("Vollkorn", "getrocknet", "rot", "TK"): such a part after an example is a kind of the thing, not another example. */
export const KIND_PART = foldedSet(
  ...[...PRODUCT_WORDS, ...KIND_WORDS, ...KIND_CHANGER_WORDS],
  ...["vollkorn", "getrocknet", "gefroren", "dried", "whole", "wholegrain", "wholewheat", "glutenfrei", "laktosefrei"],
);

/** Words that make a clause a note on the recipe or the amount, not a description of the product. */
const NOTE_WORDS = wordSet([
  ...["quelle", "quellen", "autor", "autoren", "source", "genannt", "schritten", "schritt", "steps"],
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
  ...["angegeben", "angabe", "menge", "ggf", "evtl", "optional", "gehäuft", "gehäufte", "gestrichen"],
  ...["is", "are", "was", "see", "note", "amount", "depending"],
]);
/** "10 bis 15 g", "10 ml mehr": a number with one of these is an amount note. */
const RANGE_WORDS = wordSet(["bis", "mehr", "weniger", "to", "more", "less"]);

/** "Original: harina": the foreign name of the source. Without the colon "original" can be a kind ("original di Bufala"). */
const ORIGINAL_NOTE = /\boriginal\s*:/iu;
/** A fat level or a flour type: a number the product has to carry. */
const NUMBER_KIND = /\d+(?:[.,]\d+)?\s*%|\b(?:type|typ)\s*\d+/giu;
/** Words that tell a clause is about the source of the recipe: what such a clause names is not a kind of the product. */
const SOURCE_WORDS = wordSet([
  "quelle",
  "quellen",
  "autor",
  "autoren",
  "source",
  "genannt",
  "schritten",
  "schritt",
  "steps",
]);

const wordsOf = (clause: string): string[] => clause.toLowerCase().match(/[\p{L}]+/gu) ?? [];

/** The marker of a source clause and the one word that follows it ("in der Quelle Sonnenblumenöl", "laut Quelle: ungesalzen"). */
const SOURCE_WORD = /^(?:in\s+der\s+|laut\s+)quelle:?\s+(\p{L}[\p{L}-]*)$/iu;

const sourceWord = (clause: string): string | undefined => {
  const word = SOURCE_WORD.exec(clause.trim())?.[1];
  return word && !wordsOf(word).some((w) => NOTE_WORDS.has(w)) ? word : undefined;
};

/**
 * The product a clause names as written in the source: one capitalised word right after "in der Quelle" or "laut Quelle"
 * (a bare "Quelle: Name" is a name of a source and no marker).
 */
export const sourceProduct = (clause: string): string | undefined => {
  const word = sourceWord(clause);
  return word && /^\p{Lu}/u.test(word) ? word : undefined;
};

/** Is this one clause (no comma, no semicolon) a note on the recipe or the amount? A negation alone ("nicht mehlig") is a kind and stays. */
export function isNoteClause(clause: string): boolean {
  const ws = wordsOf(clause);
  if (ORIGINAL_NOTE.test(clause) || ws.some((w) => NOTE_WORDS.has(w))) return true;
  return /\d/.test(clause) && ws.some((w) => RANGE_WORDS.has(w));
}

const carriesKindWord = (clause: string): boolean =>
  (clause.match(/[\p{L}]+/gu) ?? []).some((w) => inSetOrDeclined(KIND_PART, normalize(w))) ||
  /\d\s*%|\b(?:type|typ)\s*\d/iu.test(clause);

/**
 * What of a dropped clause still says what the product is, when nothing else of the bracket does: "festkochende sind besser" keeps
 * "festkochende", "30 % oder mehr" keeps "30 %". A clause about the source, and a range ("11 bis 15 %"), keeps nothing.
 */
function keptKinds(clause: string): string {
  const ws = wordsOf(clause);
  if (ws.some((w) => SOURCE_WORDS.has(w)) || ORIGINAL_NOTE.test(clause)) return "";
  // Numbers only from a clause that is a note by its amount alone ("30 % oder mehr"), not by a verb ("entspricht etwa Type 405").
  const range = ws.some((w) => w === "bis" || w === "to" || NOTE_WORDS.has(w));
  const numbers = range ? [] : (clause.match(NUMBER_KIND) ?? []);
  const words = (clause.match(/[\p{L}]+/gu) ?? []).filter((w) => inSetOrDeclined(KIND_PART, normalize(w)));
  return [...words, ...(range ? [] : numbers)].join(" ");
}

/**
 * The text without its note clauses; a clause that names a product of the source becomes "laut Quelle X". Commas inside numbers stay.
 * A note that is the only place a kind stands ("festkochende sind besser") gives the kind back, so the line is not matched wider.
 */
export function withoutNotes(text: string): string {
  const out: string[] = [];
  const dropped: string[] = [];
  for (const clause of text.split(/\s*[;,](?!\d)\s*/)) {
    const c = clause.trim();
    if (!c) continue;
    const product = sourceProduct(c);
    const word = sourceWord(c);
    if (product) out.push(`${SOURCE_MARKER} ${product}`);
    else if (word) out.push(word);
    else if (isNoteClause(c)) dropped.push(c);
    else out.push(c);
  }
  if (!out.some(carriesKindWord)) {
    const kept = dropped.map(keptKinds).filter(Boolean);
    if (kept.length) out.push(kept.join(" "));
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
