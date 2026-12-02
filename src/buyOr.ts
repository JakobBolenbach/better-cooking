// "X oder Y" in a name to buy: the two sides are two names only where each side carries a noun of its own. "rote oder gelbe Paprika" is
// one noun with two adjectives, "Schweine- oder Rinderhack" one compound with two beginnings; cutting those at "oder" leaves a
// fragment ("rote", "Schweine-") that the matcher would read as a whole name. Pure, tested in tests/buyOr.test.ts.
import { ingredientKeyUncached } from "./ingredientKey";
import { KIND_WORDS } from "./productMatchWords";
import { lettersOf, tail } from "./ingredientWords";

const SEPARATOR = /\s(?:oder|or)\s/iu;

/** Heads of German compounds, longest first: what "Schweine-" gets from the word behind "oder" ("Rinderhack" → "hack"). */
const HEADS = [
  ...[
    "hackfleisch",
    "bouillon",
    "schinken",
    "schnitzel",
    "joghurt",
    "paprika",
    "brühe",
    "nudeln",
    "zucker",
    "butter",
    "fleisch",
  ],
  ...[
    "wurst",
    "käse",
    "salat",
    "soße",
    "sauce",
    "essig",
    "saft",
    "milch",
    "sahne",
    "creme",
    "quark",
    "brot",
    "reis",
    "kerne",
  ],
  ...[
    "nüsse",
    "pilze",
    "zwiebeln",
    "mehl",
    "hack",
    "fond",
    "öl",
    "wein",
    "bier",
    "salz",
    "senf",
    "honig",
    "sirup",
    "pulver",
  ],
  ...[
    "paste",
    "mus",
    "gurken",
    "bohnen",
    "linsen",
    "erbsen",
    "filet",
    "brust",
    "speck",
    "flocken",
    "schoten",
    "kohl",
    "tee",
  ],
].sort((a, b) => b.length - a.length);

/** Adjectives that stand in front of a noun without being one ("rote", "frische", "große"); the kind words of the matcher and a few more. */
const ADJECTIVES = new Set(
  [
    ...KIND_WORDS,
    ...[
      "frisch",
      "getrocknet",
      "gefroren",
      "klein",
      "groß",
      "reif",
      "fein",
      "grob",
      "weich",
      "hart",
      "jung",
      "ganz",
      "mager",
    ],
    ...["gemahlen", "gehackt", "geschält", "geräuchert", "mittelgroß", "normal", "gesalzen", "ungesalzen", "natur"],
  ].map((w) => tail(ingredientKeyUncached(w) || w.toLowerCase())),
);

/** Nouns of ingredients that stand alone in front of "oder"/"or" (the heads above, and English ones): a single word of these is a name, any other single word may be an adjective. */
const NOUNS = [
  ...["sugar", "butter", "milk", "cream", "flour", "salt", "oil", "rice", "honey", "cheese", "pepper", "yogurt"],
  ...["vinegar", "wine", "stock", "broth", "onion", "garlic", "potato", "apple", "lemon", "lime", "egg", "bread"],
  ...["Zitrone", "Limette", "Knoblauch", "Kartoffel", "Apfel", "Ei", "Margarine", "Zucker", "Schmand", "Ghee"],
].map((w) => w.toLowerCase());
/** English adjectives: they end like German inflections ("white") or none, and are no German adjective of KIND_WORDS. */
const ENGLISH_ADJECTIVES = new Set([
  ...["red", "yellow", "green", "white", "black", "brown", "orange", "purple", "fresh", "frozen", "dried", "ripe"],
  ...["large", "small", "raw", "cooked", "sweet", "hot", "mild", "whole", "light", "dark", "plain", "ground"],
]);
const isNoun = (w: string): boolean => {
  const lower = w.toLowerCase();
  return NOUNS.includes(lower) || HEADS.some((h) => lower === h || lower.endsWith(h));
};

const wordsOf = (text: string): string[] => text.split(/\s+/).map(lettersOf).filter(Boolean);
const isAdjective = (w: string): boolean => ADJECTIVES.has(tail(ingredientKeyUncached(w) || w.toLowerCase()));
const inflection = (w: string): string => /(?:en|er|es|em|e)$/iu.exec(w)?.[0].toLowerCase() ?? "";

/** The compound head the word ends in ("Rinderhack" → "hack"), if it is a known one with something in front of it. */
const headOf = (word: string): string | undefined => {
  const lower = word.toLowerCase();
  return HEADS.find((h) => lower.endsWith(h) && lower.length > h.length + 1);
};

/**
 * The names a text offers at "oder"/"or", each a name of its own. A side without a noun gets the one of the side behind it: "rote oder
 * gelbe Paprika" → "rote Paprika", "gelbe Paprika"; "Weizen- oder Dinkelmehl" → "Weizenmehl", "Dinkelmehl". A hyphen part whose head
 * is not known is left out (the side behind it is a name by itself). Where it cannot be told whether a side is a noun ("Pilze oder
 * frische Kräuter": both sides end like adjectives), nothing is cut: the text stays one name that no product meets by chance.
 */
export function splitOr(text: string): string[] {
  const parts = text
    .split(SEPARATOR)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return [text];
  const out = [parts[parts.length - 1]];
  for (let i = parts.length - 2; i >= 0; i--) {
    const left = parts[i];
    const right = out[0];
    const rightWords = wordsOf(right);
    const noun = rightWords[rightWords.length - 1] ?? "";
    const leftWords = wordsOf(left);
    if (/-$/u.test(left)) {
      const head = headOf(noun);
      if (head) out.unshift(`${left.slice(0, -1)}${head}`);
      continue;
    }
    if (leftWords.length && leftWords.every(isAdjective)) {
      if (rightWords.length > 1) out.unshift(`${left} ${noun}`);
      continue;
    }
    // One word in front of a longer right side is an adjective of its noun ("red or yellow bell pepper", "white or brown sugar") unless it is
    // a noun we know; one inflected alike with the right side's first word probably is, too ("frische oder getrocknete Kräuter").
    const first = rightWords[0] ?? "";
    if (leftWords.length === 1 && rightWords.length > 1) {
      const own = inflection(left);
      if ((own && own === inflection(first)) || ((!own || ENGLISH_ADJECTIVES.has(left.toLowerCase())) && !isNoun(left)))
        return [text];
    }
    out.unshift(left);
  }
  return out;
}
