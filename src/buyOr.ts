// "X oder Y" in a name to buy: the two sides are two names only where each side carries a noun of its own. "rote oder gelbe Paprika" is
// one noun with two adjectives, "Schweine- oder Rinderhack" one compound with two beginnings; cutting those at "oder" leaves a
// fragment ("rote", "Schweine-") that the matcher would read as a whole name. Pure, tested in tests/buyOr.test.ts.
import { ingredientKeyUncached } from "./ingredientKey";
import { KIND_WORDS } from "./productMatchWords";
import { inflectionOf, lettersOf, tail } from "./ingredientWords";
import { isWater } from "./water";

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

/** German nouns that stand alone in front of "oder" besides the heads above (English words are no case: an English single word in front of a longer side is the modifier of its head). */
const NOUNS = [
  "Zitrone",
  "Limette",
  "Knoblauch",
  "Kartoffel",
  "Apfel",
  "Ei",
  "Margarine",
  "Zucker",
  "Schmand",
  "Ghee",
].map((w) => w.toLowerCase());
const isNoun = (w: string): boolean => {
  const lower = w.toLowerCase();
  return NOUNS.includes(lower) || HEADS.some((h) => lower === h || lower.endsWith(h));
};

const wordsOf = (text: string): string[] => text.split(/\s+/).map(lettersOf).filter(Boolean);
const isAdjective = (w: string): boolean => ADJECTIVES.has(tail(ingredientKeyUncached(w) || w.toLowerCase()));

/**
 * English nouns that are practically never the modifier of a head: "butter or olive oil", "honey or maple syrup" are two names. A
 * deliberate list (case-insensitive), not a rule over English words. Not cut where the right side starts with an adjective ("milk or
 * dark chocolate", "rice or white wine vinegar": there the word is a modifier or the right side is a kind).
 */
const ENGLISH_MODIFIERS = new Set(
  "dark,white,brown,red,green,yellow,black,whole,fresh,frozen,dried,light,sweet,sour,plain,unsalted,salted,skim,low,full,fat,extra,raw,smoked,ground,wild,basmati".split(
    ",",
  ),
);
const ENGLISH_NOUNS = new Set(
  "butter,oil,olive oil,honey,maple syrup,sugar,brown sugar,milk,cream,stock,broth,water,rice,pasta,flour,yogurt,cheese,lemon,lime,vinegar,wine".split(
    ",",
  ),
);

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
  // Water is never bought, on whichever side and whatever the other side looks like ("water or chicken broth" buys the broth).
  const dry = parts.filter((p) => !isWater(p));
  if (dry.length < parts.length) return dry.length ? splitOr(dry.join(" or ")) : [text];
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
    // One word in front of a longer right side: an English one (lowercase) is the modifier of the right side's head ("chicken or vegetable
    // stock", "red or yellow bell pepper"), so nothing is cut, unless it is a noun from the short list ENGLISH_NOUNS ("butter or olive
    // oil") and the right side does not start with an adjective. A German one is cut only if it is a noun the plugin knows ("Honig oder
    // brauner Zucker"); one of the list NOUNS is cut whatever its ending, any other one inflected alike with the right side's first word
    // ("Pilze" | "frische") is an adjective.
    if (leftWords.length === 1 && rightWords.length > 1) {
      const lower = left.toLowerCase();
      const listed = NOUNS.includes(lower) && /^\p{Lu}/u.test(left);
      const german = /^\p{Lu}/u.test(left) && isNoun(left);
      const english =
        ENGLISH_NOUNS.has(lower) && !isAdjective(rightWords[0]) && !ENGLISH_MODIFIERS.has(rightWords[0].toLowerCase());
      const own = inflectionOf(left);
      const alike = !listed && !english && own !== "" && own === inflectionOf(rightWords[0]);
      if (!(german || english) || alike) return [text];
    }
    out.unshift(left);
  }
  return out;
}
