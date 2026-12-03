// "X oder Y" in a name to buy: the two sides are two names only where each side carries a noun of its own. "rote oder gelbe Paprika" is
// one noun with two adjectives, "Schweine- oder Rinderhack" one compound with two beginnings; cutting those at "oder" leaves a
// fragment ("rote", "Schweine-") that the matcher would read as a whole name. Pure, tested in tests/buyOr.test.ts.
import { ingredientKeyUncached } from "./ingredientKey";
import { hasRejection } from "./ingredientNotes";
import { KIND_WORDS } from "./productMatchWords";
import { inflectionOf, lettersOf, tail } from "./ingredientWords";
import { isWater, isWaterAdjective } from "./water";

const SEPARATOR = /\s(?:oder|or)\s/iu;

/** Heads of German compounds, longest first: what "Schweine-" gets from the word behind "oder" ("Rinderhack" → "hack"). */
const HEADS = [
  ...[
    "hackfleisch",
    "bouillon",
    "wasser",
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
 * deliberate list (case-insensitive), not a rule over English words. Cut only where the right side is itself one of them: "flour or corn
 * tortillas", "rice or cider vinegar", "milk or dark chocolate" stay one name (the left word is the modifier of the right side's head).
 * Water is the exception: it is dropped beside whatever the right side is ("water or chicken broth").
 */
const ENGLISH_NOUNS = new Set(
  "butter,oil,olive oil,honey,maple syrup,sugar,brown sugar,milk,cream,stock,broth,water,rice,pasta,flour,yogurt,cheese,lemon,lime,vinegar,wine".split(
    ",",
  ),
);

/**
 * Is the side beside a water only an adjective of that water ("heißes", "hot")? The adjective is recognised, not the noun: one
 * word that `isWaterAdjective` (src/water.ts) knows. Everything else ("lemon juice", "coffee", "Rum", "frische Brühe") is a name and
 * replaces the water.
 */
function isWaterSide(side: string): boolean {
  const words = wordsOf(side);
  return words.length === 1 && isWaterAdjective(words[0]);
}

/**
 * "neutral" in front of an oil: "neutrales Öl", "geschmacksneutrales Speiseöl", "neutral-tasting oil", "neutral cooking oil", with a use
 * phrase of any length behind it ("zum Braten und Frittieren", "für die Pfanne", "for deep-frying").
 */
const NEUTRAL_LEAD = /^(?:geschmacks)?neutral(?:e|er|es|en|em)?(?:[\s-]+tasting)?\s+/iu;
const USE_PHRASE = /\s+(?:zum|zur|fürs|für|for)\s+.+$/iu;
const GENERIC_OIL = /^(?:öl|pflanzenöl|speiseöl|(?:cooking\s+|vegetable\s+)?oil)$/iu;
// Oils that are neutral by nature: "neutral" is no variety there and goes. For any other oil it is the word that tells the product apart
// (Kokosöl desodoriert/geschmacksneutral vs. nativ, Sesamöl neutral vs. geröstet) and stays in the name as a required word.
const NEUTRAL_BY_NATURE =
  /^(?:raps|sonnenblumen|brat|maiskeim|distel|soja)öl$|^(?:rapeseed|canola|sunflower|corn|safflower|soybean)\s+oil$/iu;

/**
 * The names a (cleaned) name stands for: a generic "neutrales Öl" is "Sonnenblumenöl", then "Rapsöl"; "neutral" in front of a concrete oil
 * ("neutrales Rapsöl") is only an optional word and goes, the oil stays, but only for an oil that is neutral by nature; for Kokosöl or Sesamöl
 * "neutral" tells the variety apart and stays; any other name is its own.
 */
export function neutralOilNames(name: string): string[] {
  const text = name.trim();
  const lead = NEUTRAL_LEAD.exec(text);
  if (!lead) return [name];
  const oil = text.slice(lead[0].length).replace(USE_PHRASE, "").trim();
  if (GENERIC_OIL.test(oil)) return ["Sonnenblumenöl", "Rapsöl"];
  return NEUTRAL_BY_NATURE.test(oil) ? [oil] : [name];
}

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
  // A name with a rejecting clause ("TK sind nicht geeignet") is one name: a side cut off from the clause would search for the rejected kind.
  if (hasRejection(text)) return [text];
  const names = splitRaw(text);
  // Water is never bought, on whichever side: dropped from the finished names ("kaltes oder lauwarmes Wasser" has been completed
  // first, "Mineral- oder Leitungswasser" buys the Mineralwasser). Only water: the text stays one name, the callers drop it.
  const dry = names.filter((n) => !isWater(n));
  return dry.length ? dry : names;
}

function splitRaw(text: string): string[] {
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
    // Water is dropped beside whatever the other side is, before any other rule ("Wasser oder heißer Fond"): the water side is
    // never a name to buy. A hyphen part ("Mineral-") and the adjective of a water ("kaltes oder lauwarmes Wasser") are no water side.
    const hyphen = /-$/u.test(left);
    const wateryAdjective = leftWords.length === 1 && rightWords.length > 1 && isWater(`${left} ${noun}`);
    if (isWater(left)) continue;
    if (!hyphen && !wateryAdjective && isWater(right)) {
      // A name replaces the water; a bare adjective ("heißes oder Wasser") belongs to the water.
      if (!isWaterSide(left)) out[0] = left;
      continue;
    }
    if (hyphen) {
      const head = headOf(noun);
      if (head) out.unshift(`${left.slice(0, -1)}${head}`);
      continue;
    }
    // "kaltes oder lauwarmes Wasser": the adjective of a water gets the noun of the side behind it, whatever the adjective is.
    if (wateryAdjective) {
      out.unshift(`${left} ${noun}`);
      continue;
    }
    if (leftWords.length && leftWords.every(isAdjective)) {
      if (rightWords.length > 1) out.unshift(`${left} ${noun}`);
      continue;
    }
    // One word in front of a longer right side: an English one (lowercase) is the modifier of the right side's head ("chicken or vegetable
    // stock", "flour or corn tortillas"), so nothing is cut, unless it is a noun from the list ENGLISH_NOUNS and the right side is one too
    // ("butter or olive oil"), or it is water. A German one is cut only if it is a noun the plugin knows ("Honig oder
    // brauner Zucker"); one of the list NOUNS is cut whatever its ending, any other one inflected alike with the right side's first word
    // ("Pilze" | "frische") is an adjective.
    if (leftWords.length === 1 && rightWords.length > 1) {
      const lower = left.toLowerCase();
      const listed = NOUNS.includes(lower) && /^\p{Lu}/u.test(left);
      const german = /^\p{Lu}/u.test(left) && isNoun(left);
      const english =
        ENGLISH_NOUNS.has(lower) && (isWater(left) || ENGLISH_NOUNS.has(right.toLowerCase().replace(/\s+/g, " ")));
      const own = inflectionOf(left);
      const alike = !listed && !english && own !== "" && own === inflectionOf(rightWords[0]);
      if (!(german || english) || alike) return [text];
    }
    out.unshift(left);
  }
  return out;
}
