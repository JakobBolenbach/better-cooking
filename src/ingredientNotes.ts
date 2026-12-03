// Notes in a list name that are no part of what is bought: a clause with a verb or a function word ("Gewicht ist unbekannt"), an amount
// note ("3 bis 5 g", "evtl. 20 ml weniger"), a source note ("laut Quelle besser", "Original: ...") and a place note ("aus dem Kühlregal").
// `split` (src/ingredientTail.ts) drops them before the comma parts and brackets are read as kinds, so none of their words becomes a
// word every product title must have. A product the source names ("in der Quelle Himbeeressig") is kept as "laut Quelle Himbeeressig":
// an alternative that is tried first (src/buyName.ts). Pure, tested in tests/ingredientNotes.test.ts.

import {
  ALTERNATIVE_WORDS,
  EXAMPLE_WORDS,
  KIND_CHANGER_WORDS,
  PRODUCT_WORDS,
  foldedSet,
  inSetOrDeclined,
  normalize,
} from "./ingredientWords";
import { namesPrefixedType } from "./flourType";
import { KIND_WORDS } from "./productMatchWords";

/** The marker written for a product a source names; one of ALTERNATIVE_WORDS (src/ingredientWords.ts). */
export const SOURCE_MARKER = "laut Quelle";

const wordSet = (list: string[]): Set<string> => new Set(list);

/** Words of a part that make another product ("Vollkorn", "getrocknet", "rot", "TK"): such a part after an example is a kind of the thing, not another example. */
export const KIND_PART = foldedSet(
  ...[...PRODUCT_WORDS, ...KIND_WORDS, ...KIND_CHANGER_WORDS],
  ...[
    "vollkorn",
    "getrocknet",
    "gefroren",
    "dried",
    "whole",
    "wholegrain",
    "wholewheat",
    "glutenfrei",
    "laktosefrei",
    "gesalzen",
    "ungesalzen",
  ],
);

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

/** Words that make a clause a note on the recipe or the amount, not a description of the product. */
const NOTE_WORDS = wordSet([
  ...SOURCE_WORDS,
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
/** "3 bis 5 g", "10 ml mehr": a number with one of these is an amount note. */
const RANGE_WORDS = wordSet(["bis", "mehr", "weniger", "to", "more", "less"]);

/** "Original: arroz": the foreign name of the source. Without the colon "original" can be a kind ("original di Bufala"). */
const ORIGINAL_NOTE = /\boriginal\s*:/iu;
/** A fat level or a flour type: a number the product has to carry. */
const NUMBER_KIND = /\d+(?:[.,]\d+)?\s*%|\b(?:type|typ)\s*\d+/giu;
const wordsOf = (clause: string): string[] => clause.toLowerCase().match(/[\p{L}]+/gu) ?? [];

/** The marker of a source clause and the one word that follows it ("in der Quelle Himbeeressig", "laut Quelle: ungesalzen"). */
const SOURCE_WORD = /^(?:in\s+der\s+|laut\s+)quelle:?\s+(\p{L}[\p{L}-]*)$/iu;

const SALT_KIND = new Set(["gesalzen", "ungesalzen", "natur"]);

/** The word after the marker: a product (capitalised), or a kind ("laut Quelle ungesalzen"); an amount or a verb word is no kind. */
const sourceWord = (clause: string): string | undefined => {
  const word = SOURCE_WORD.exec(clause.trim())?.[1];
  if (!word) return undefined;
  if (/^\p{Lu}/u.test(word)) return wordsOf(word).some((w) => NOTE_WORDS.has(w)) ? undefined : word;
  const w = word.toLowerCase();
  return SALT_KIND.has(w) || inSetOrDeclined(KIND_PART, normalize(w)) ? word : undefined;
};

/**
 * The product a clause names as written in the source: one capitalised word right after "in der Quelle" or "laut Quelle"
 * (a bare "Quelle: Name" is a name of a source and no marker).
 */
export const sourceProduct = (clause: string): string | undefined => {
  const word = sourceWord(clause);
  return word && /^\p{Lu}/u.test(word) ? word : undefined;
};

/** Is a list alternative one that names a product of the source ("laut Quelle Himbeeressig")? */
export const isSourceAlternative = (alternative: string): boolean =>
  new RegExp(`^${SOURCE_MARKER}`, "iu").test(alternative);

/** Is this one clause (no comma, no semicolon) a note on the recipe or the amount? A negation alone ("nicht mehlig") is a kind and stays. */
export function isNoteClause(clause: string): boolean {
  const ws = wordsOf(clause);
  if (ORIGINAL_NOTE.test(clause) || ws.some((w) => NOTE_WORDS.has(w))) return true;
  return /\d/.test(clause) && ws.some((w) => RANGE_WORDS.has(w));
}

/** Does the part carry a kind or product word, a fat level or a flour type? */
export const carriesKind = (part: string): boolean =>
  (normalize(part).match(/[\p{L}]+/gu) ?? []).some((w) => inSetOrDeclined(KIND_PART, w)) ||
  /\d\s*%|\b(?:type|typ)\s*\d/iu.test(part) ||
  namesPrefixedType(part);

/** A clause that rejects or warns ("TK sind nicht geeignet", "frische sind zu salzig"): what it names is not wanted. */
const REJECTION_WORDS = wordSet([
  ...[
    "nicht",
    "kein",
    "keine",
    "keinen",
    "keiner",
    "zu",
    "nie",
    "niemals",
    "ungeeignet",
    "vermeiden",
    "unnötig",
    "ohne",
  ],
  ...["not", "no", "never", "avoid", "unsuitable", "unnecessary", "without"],
]);
/** "zu bevorzugen" recommends, it does not reject like "zu salzig". */
const ZU_RECOMMENDS = /\bzu\s+(?:bevorzugen|empfehlen|verwenden|nehmen|wählen)\b/giu;
const rejects = (clause: string): boolean =>
  wordsOf(clause.replace(ZU_RECOMMENDS, " ")).some((w) => REJECTION_WORDS.has(w));
/** Words of a note on the amount or the recipe: "Menge nicht angegeben", "laut Quelle zu salzig" say nothing about the product. */
const AMOUNT_WORDS = wordSet([
  "menge",
  "angabe",
  "angegeben",
  "gewicht",
  "amount",
  "bis",
  "mehr",
  "weniger",
  "to",
  "more",
  "less",
]);

/**
 * A clause that rejects a kind of the product ("TK sind nicht geeignet", "keine TK oder Dosenware"): it names a kind (`carriesKind`) and has no
 * source or amount word; a verb is not needed. A negated kind alone without "oder" ("nicht gesalzen", "ohne Haut") stays a kind. Every other clause with a negation or "zu" is a note ("Menge nicht angegeben", "laut Quelle zu salzig") and drops.
 */
export function isRejection(clause: string): boolean {
  const ws = wordsOf(clause);
  if (ORIGINAL_NOTE.test(clause) || ws.some((w) => SOURCE_WORDS.has(w) || AMOUNT_WORDS.has(w))) return false;
  return rejects(clause) && carriesKind(clause) && !(!OR_WORD.test(clause) && ws.every(negationOrKind));
}
const OR_WORD = /(?:^|\s)(?:oder|or)(?:\s|$)/iu;
/** A negation word or a kind word: with nothing else a clause is a negated kind ("nicht gesalzen", "ohne Haut"), no rejection. */
const negationOrKind = (w: string): boolean => REJECTION_WORDS.has(w) || inSetOrDeclined(KIND_PART, w);

/** Has the name (brackets, comma and semicolon parts) a rejecting clause? Such a name stays as written (`plainName`). */
export const hasRejection = (name: string): boolean => name.split(/[()]|\s*[;,](?!\d)\s*/).some(isRejection);

/** Words after "ist"/"sind" that recommend the subject. */
const RECOMMENDS = wordSet([
  "besser",
  "empfohlen",
  "empfehlenswert",
  "ideal",
  "optimal",
  "bevorzugt",
  "bevorzugen",
  "empfehlen",
  "vorzuziehen",
  "best",
  "besten",
  "better",
  "recommended",
  "preferred",
  "verwenden",
  "nehmen",
  "wählen",
]);
/** The recommending word stands right behind the verb ("sind besser", "ist am besten"); any other word between them ("weniger zu empfehlen", "kaum besser", "less recommended") turns it round or weakens it. */
const recommendsRight = (rest: string): boolean => {
  const ws = wordsOf(rest);
  const at = ws.findIndex((w) => w !== "am" && w !== "zu");
  return at >= 0 && RECOMMENDS.has(ws[at]);
};
const VERB = /^(.*?)\b(?:ist|sind|wird|werden|is|are)\b(.*)$/isu;
/** A word that makes a clause an option or an example, not a plain statement. */
const OPEN_WORDS = foldedSet(
  ...["oder", "or", "auch", "also", "evtl", "ggf", "optional", "und", "and", "egal", "möglich", "alternativ"],
  ...ALTERNATIVE_WORDS.flatMap((w) => w.split(" ")),
  ...EXAMPLE_WORDS.flatMap((w) => w.split(" ")),
);

/**
 * The kind a note recommends: only "<kind> ist/sind/wird besser|empfohlen|ideal" with the kind as the subject before the verb
 * ("festkochende sind besser" is "festkochende", "70 % ist ideal" is "70 %"). Everything else gives nothing: an adverb ("leicht
 * anpassbar", "gekocht angegeben"), an option ("TK ist auch ok", "evtl. Vollkorn"), a source note, a range, a conversion.
 */
function keptKinds(clause: string): string {
  // "30 % oder mehr": a minimum is still the fat level the product has to carry.
  const minimum = /^\s*(\d+(?:[.,]\d+)?\s*%)\s+(?:oder|or)\s+(?:mehr|more)\s*$/iu.exec(clause);
  if (minimum) return minimum[1];
  const m = VERB.exec(clause.replace(ZU_RECOMMENDS, " empfehlen "));
  if (!m || rejects(clause) || ORIGINAL_NOTE.test(clause)) return "";
  const [subject, rest] = [m[1], m[2]];
  const all = [...wordsOf(subject), ...wordsOf(rest)];
  if (all.some((w) => SOURCE_WORDS.has(w) || OPEN_WORDS.has(w) || w === "bis" || w === "to" || w === "entspricht"))
    return "";
  if (!recommendsRight(rest)) return "";
  const numbers = subject.match(NUMBER_KIND) ?? [];
  const bare = subject.replace(NUMBER_KIND, " ");
  const words = bare.match(/[\p{L}]+/gu) ?? [];
  if (words.length + numbers.length === 0 || !words.every((w) => inSetOrDeclined(KIND_PART, normalize(w)))) return "";
  return [...words, ...numbers].join(" ");
}

/** What of the dropped clauses of a whole name (brackets and comma parts) still says what the product is, when no other part does. */
export const keptKindsOf = (dropped: string[]): string => dropped.map(keptKinds).filter(Boolean).join(" ");

/** The name of a line with a rejecting clause as written, each bracket as a comma part in its place ("Joghurt (laktosefreier ist nicht nötig)" is "Joghurt, laktosefreier ist nicht nötig"). */
export const asWritten = (text: string): string =>
  text
    .replace(/\s*\(([^)]*)\)/g, (_m, inner: string) => `, ${inner.trim()}`)
    .replace(/\s+/g, " ")
    .replace(/\s+,/g, ",")
    .trim();

/**
 * The text without its note clauses; a clause that names a product of the source becomes "laut Quelle X". Commas inside numbers stay.
 * A clause that rejects a kind ("TK sind nicht geeignet", `isRejection`) stays as written: its words are required, so nothing is matched wider (no gain, no
 * harm); `plainName` keeps the whole name then. The dropped clauses go to `dropped` when given, so the caller can read the kind they recommend once it has seen all parts.
 */
export function withoutNotes(text: string, dropped: string[] = []): string {
  const out: string[] = [];
  for (const clause of text.split(/\s*[;,](?!\d)\s*/)) {
    const c = clause.trim();
    if (!c) continue;
    const product = sourceProduct(c);
    const word = sourceWord(c);
    if (product) out.push(`${SOURCE_MARKER} ${product}`);
    else if (word) out.push(word);
    else if (isNoteClause(c) && !isRejection(c)) dropped.push(c);
    else out.push(c);
  }
  return out.join(", ");
}

/** "aus dem Kühlregal", "im Kühlschrank-Regal", "von der Kühltheke": a shelf of a store; nothing is told about the product. "Kühltruhe" is not listed: it can be a freezer. */
const CHILLED_PLACE =
  /(^|[^\p{L}-])(?:aus|von|im|vom)\s+(?:dem\s+|der\s+)?Kühl(?:regal|theke|schrank|fach)[\p{L}-]*/giu;
/** The frozen shelf: the word "TK" stays, so frozen is not mixed with fresh. */
const FROZEN_PLACE = /(^|[^\p{L}-])(?:aus|von|im|vom)\s+(?:dem\s+|der\s+)?(?:Tiefkühl|Gefrier)[\p{L}-]*/giu;

/** The text without the place of the shelf ("Pasta von der Kühltheke" is "Pasta"); the frozen shelf becomes "TK". */
export const withoutPlaceNote = (text: string): string =>
  text.replace(FROZEN_PLACE, "$1 TK ").replace(CHILLED_PLACE, "$1 ");
