// "What can I cook?" (#249): reads what the user says they have, as free text, often dictated by voice ("Ich hab noch
// ein paar Tomaten, eine halbe Packung Spaghetti und Sahne", "I still have some tomatoes, half a pack of spaghetti and
// cream"). Pure, no AI, nothing leaves the device. Result: the items as short names, one per ingredient.
//
// The text is cut into sentences and pieces (comma, "und"/"and", "&", "+", "mit"/"with", ...). In a piece the words
// that are no part of an ingredient fall away: pronouns and verbs ("ich habe noch"), amounts and number words
// ("ein paar", "halbe", "2"), packaging and units ("Packung", "pack of", "g"), where it is ("im Kühlschrank"). A negation
// ("keine Eier", "no eggs", "ohne Milch", "Reis ist alle") removes what it covers up to the next "aber"/"but" or the end
// of the sentence: a false "you have it" is worse than a miss (the rule of the shopping list, src/cookFromHome.ts).
// Typos are corrected only against the words of the user's own recipes (`correctTypos`).
import { PREPOSITIONS, normalize } from "./ingredientWords";
import { FIXED_PAIRS, UNIT_FORMS, UNITS } from "./units";

const fold = (w: string) => normalize(w.replace(/['’`´]/g, ""));
const folded = (...lists: string[][]) => new Set(lists.flat().map(fold));

/** Words of a sentence about the speaker, not about food: pronouns, verbs, small words, what the user wants to do. */
const SENTENCE = folded(
  ["ich", "wir", "du", "hab", "habe", "haben", "hatte", "hätte", "hatten", "noch", "da", "hier", "dazu", "daheim"],
  ["übrig", "herum", "liegen", "liegt", "gibt", "es", "ist", "sind", "war", "wäre", "gerade", "grad", "jetzt"],
  ["aktuell", "momentan", "auch", "außerdem", "dann", "also", "ähm", "äh", "halt", "eben", "mal", "bitte", "gern"],
  ["gerne", "möchte", "möchten", "will", "wollen", "würde", "würden", "kann", "kochen", "backen", "machen", "essen"],
  ["brauche", "suche", "rezept", "rezepte", "idee", "ideen", "vorschlag", "heute", "abend", "mittag", "nur", "sonst"],
  [
    "vielleicht",
    "eigentlich",
    "ja",
    "genau",
    "ok",
    "okay",
    "so",
    "was",
    "etwas",
    "irgendwas",
    "zuhause",
    "kühlschrank",
  ],
  ["i", "ive", "im", "we", "you", "have", "has", "had", "got", "still", "left", "leftover", "leftovers", "remaining"],
  ["over", "there", "theres", "is", "are", "was", "were", "it", "its", "just", "only", "maybe", "perhaps", "like"],
  ["um", "uh", "well", "yes", "please", "want", "would", "wanna", "need", "looking", "cook", "make", "bake", "eat"],
  ["recipe", "recipes", "idea", "ideas", "today", "tonight", "dinner", "lunch", "also", "something", "anything"],
  ["what", "to", "for", "home", "fridge", "pantry", "cupboard", "kitchen", "dazu", "also", "now", "right", "currently"],
);

/** Articles and words of an amount: "ein paar", "eine halbe", "a couple of", "some", "about". */
const AMOUNT = folded(
  ["ein", "eine", "einen", "einem", "einer", "eines", "der", "die", "das", "den", "dem", "des", "mein", "meine"],
  ["meinen", "meiner", "meinem", "paar", "bisschen", "bissl", "bisserl", "wenig", "wenige", "einige", "mehrere"],
  ["viele", "viel", "ganz", "ganze", "ganzen", "ganzes", "halb", "halbe", "halber", "halbes", "halben", "viertel"],
  ["dutzend", "anderthalb", "eineinhalb", "circa", "ca", "etwa", "rund", "ungefähr", "zwei", "drei", "vier"],
  ["fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf", "a", "an", "the", "my", "our", "some", "any"],
  ["few", "couple", "several", "many", "lot", "lots", "plenty", "little", "bit", "half", "quarter", "dozen", "one"],
  ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "about", "around"],
  ["approximately", "roughly", "more", "less"],
);

/** Packaging and portions that are never the ingredient, also at the end of a piece ("I have a can."). */
const PACKAGING = folded(
  ["packung", "packungen", "pack", "packs", "packet", "packets", "package", "packages", "pck", "pkg", "päckchen"],
  ["dose", "dosen", "glas", "gläser", "becher", "bund", "bündel", "flasche", "flaschen", "tüte", "tüten", "beutel"],
  ["schachtel", "netz", "tube", "tuben", "kiste", "karton", "tin", "tins", "can", "cans", "jar", "jars", "bottle"],
  ["bottles", "bag", "bags", "box", "boxes", "bunch", "bunches", "carton", "tub", "bowl", "handvoll", "handful"],
  [
    "scheibe",
    "scheiben",
    "slice",
    "slices",
    "stück",
    "stücke",
    "piece",
    "pieces",
    "rest",
    "reste",
    "restchen",
    "loaf",
    "loaves",
    "laib",
  ],
);

/** Units of an amount; dropped in front of a name ("500 g Mehl", "2 cloves garlic"), kept at the end ("cloves"). */
const UNIT_WORDS = folded(UNITS, Object.entries(UNIT_FORMS).flat(), FIXED_PAIRS.flat(), [
  "g",
  "kg",
  "ml",
  "l",
  "el",
  "tl",
  "tbsp",
  "tsp",
  "oz",
  "lb",
  "lbs",
  "cup",
  "cups",
]);

/** Negations that follow their noun ("Reis ist alle", "the milk is gone"): they cover their own piece only. */
const AFTER = folded([
  "leer",
  "alle",
  "aufgebraucht",
  "verbraucht",
  "gone",
  "empty",
  "finished",
  "used",
  "missing",
  "fehlt",
  "fehlen",
]);

/** "ohne"/"without": what comes before them still counts; every other negation covers its whole piece. */
const WITHOUT = folded(["ohne", "without"]);
const NEGATORS = folded(
  ["kein", "keine", "keinen", "keinem", "keiner", "keines", "nicht", "nichts", "weder", "no", "none", "not"],
  ["nothing", "neither", "dont", "doesnt", "havent", "hasnt", "isnt", "arent", "out", "ran", "ohne", "without"],
  [...AFTER],
);

const PREPOSITION_WORDS = folded(PREPOSITIONS);

const NUMBER = /^[\d½¼¾⅓⅔][\d.,/½¼¾⅓⅔-]*[\p{L}]{0,3}$/u;

/** Words that say where the things are ("im Kühlschrank", "at home", "in the pantry"), with their small words in front. */
const PLACE =
  /(^|[^\p{L}])(?:(?:im|in|auf|aus|zu|at|in the|from the|from my|in my)\s+)?(?:(?:dem|der|den|the|my|meinem|meinen)\s+)?(?:zu hause|zuhause|daheim|at home|kühlschrank|kuehlschrank|vorratsschrank|vorrat|gefrierschrank|gefrierfach|tiefkühlfach|fridge|freezer|pantry|cupboard)(?!\p{L})/giu;

/** What ends a piece: comma, semicolon, "&", "+", "/", and, with, also "sowie", and "aber"/"but" which also ends a negation. */
const JOIN = /\s*[,;&+/]\s*|\s+(?:und|and|sowie|mit|with|plus|oder|or|dann|then)\s+/iu;
const RESET = /\s+(?:aber|but|jedoch|however|sondern|dafür|nur|only|instead|stattdessen|though|although|obwohl)\s+/iu;

interface Piece {
  text: string;
  /** The piece lies under a negation. */
  negated: boolean;
}

/** The pieces of a sentence in order, each marked as negated or not. */
function piecesOf(sentence: string): Piece[] {
  const out: Piece[] = [];
  let negated = false;
  sentence.split(RESET).forEach((part) => {
    negated = false;
    for (const text of part.split(JOIN)) {
      const words = text.split(/\s+/).map(fold);
      const at = words.findIndex((w) => NEGATORS.has(w));
      if (at >= 0 && WITHOUT.has(words[at])) {
        // "Nudeln ohne Ei": the noodles are there, the egg is not (and what follows stays under it).
        out.push({ text: text.split(/\s+/).slice(0, at).join(" "), negated });
        negated = true;
      } else if (at >= 0 && AFTER.has(words[at])) {
        out.push({ text, negated: true });
      } else {
        negated ||= at >= 0;
        out.push({ text, negated });
      }
    }
  });
  return out;
}

/** The ingredient name of a piece: its words without sentence, amount and packaging words. */
function nameIn(text: string): string {
  const tokens = text
    .split(/\s+/)
    .map((t) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean);
  const kept: string[] = [];
  let measured = false;
  tokens.forEach((t, i) => {
    const w = fold(t);
    const last = i === tokens.length - 1;
    if (SENTENCE.has(w) || AMOUNT.has(w) || PACKAGING.has(w) || NUMBER.test(t) || (UNIT_WORDS.has(w) && !last)) {
      measured = true;
    } else if (measured && (w === "of" || w === "von")) {
      // "a pack of spaghetti", "eine Packung von den Spaghetti"
    } else {
      measured = false;
      kept.push(t);
    }
  });
  // The name ends at a preposition ("Tomaten aus der Dose", "tomatoes in juice"), as in the shopping list.
  const end = kept.findIndex((t, i) => i > 0 && PREPOSITION_WORDS.has(fold(t)));
  return (end > 0 ? kept.slice(0, end) : kept).join(" ");
}

/** Longest list of items read from one text; more is not what somebody says to a phone. */
const MAX_ITEMS = 60;

/**
 * The items named in a free text, in order, each once and written as typed ("Tomaten", "Spaghetti", "Sahne").
 * Negated items and sentence words are left out; a piece of one letter is no item.
 */
export function haveItems(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const prepared = text
    .replace(/\b(?:z\.\s?b\.|e\.\s?g\.|i\.\s?e\.)/giu, " ")
    .replace(/\bca\./giu, "ca ")
    .replace(PLACE, "$1 ");
  for (const sentence of prepared.split(/[.!?\n]+(?=\s|$)|\n+/u)) {
    for (const piece of piecesOf(sentence)) {
      if (piece.negated) continue;
      const name = nameIn(piece.text);
      const key = fold(name);
      if (name.length < 2 || seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
  }
  return out.slice(0, MAX_ITEMS);
}

/** Damerau-Levenshtein distance is exactly one: one letter more, less, different, or two neighbours swapped. */
function oneApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const [ra, rb] = [a.slice(i), b.slice(i)];
  if (a.length === b.length) {
    return ra.slice(1) === rb.slice(1) || (ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
  }
  return a.length > b.length ? ra.slice(1) === rb : ra === rb.slice(1);
}

/** The shortest word that is corrected: a mistake in a short word is too often another word ("Lauch", "Lachs"). */
const MIN_TYPO_LENGTH = 6;

/**
 * Typos in what was typed, corrected only to a word of the user's own recipes (`known`, words as `ingredientKey` writes
 * them): a word of six letters or more that is no known word, one letter away from exactly one known word that starts
 * with the same letter. `keep`: words that must stay as they are (kind changers and products).
 */
export function correctTypos(have: string[][], known: ReadonlySet<string>, keep: ReadonlySet<string>): string[][] {
  const fix = (w: string): string => {
    if (w.length < MIN_TYPO_LENGTH || known.has(w) || keep.has(w)) return w;
    const near = [...known].filter((k) => k.length >= MIN_TYPO_LENGTH && k[0] === w[0] && oneApart(k, w));
    return near.length === 1 ? near[0] : w;
  };
  return have.map((words) => words.map(fix));
}
