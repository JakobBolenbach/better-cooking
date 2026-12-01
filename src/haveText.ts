// "What can I cook?" (#249): reads what the user says they have, as free text, often dictated by voice ("Ich hab noch
// ein paar Tomaten, eine halbe Packung Spaghetti und Sahne", "I still have some tomatoes, half a pack of spaghetti and
// cream"). Pure, no AI, nothing leaves the device. Result: the items as short names, one per ingredient.
//
// The text is cut into sentences, clauses ("aber"/"but" and the like) and pieces (comma, "und"/"and", "&", "+", ...).
// A piece is cut at its first preposition like an ingredient name of the shopping list ("Tortellini mit Spinat" is
// "Tortellini"), and the words that are no part of an ingredient fall away: pronouns and verbs ("ich habe noch"), amounts
// and number words ("ein paar", "halbe", "2"), packaging and units ("Packung", "pack of", "g"), where it is ("im
// Kühlschrank"). The rule is the one of the shopping list: a false "you have it" is worse than a miss (src/cookFromHome.ts).
// So a piece that says the opposite is never "there": a negation ("keine Eier", "no eggs", "ohne Milch"), what is needed
// or to buy ("ich brauche Eier", "Milch kaufen"), what is gone ("Eier und Milch sind alle": backwards over the pieces of
// the clause); a piece that says what the user wants to cook ("ich möchte Lasagne machen") is no item either. A negation
// before a name goes on over the following pieces up to "aber"/"but" or the end of the sentence.
// Typos are corrected only against the words of the user's own recipes (`correctTypos`).
import {
  AMOUNT_WORDS,
  FILLER_WORDS,
  MEASURE_ABBREVIATIONS,
  MEASURE_WORDS,
  PACKAGING_WORDS,
  PREPOSITIONS,
  USE_WORDS,
  normalize,
} from "./ingredientWords";
import { TIN_UNITS } from "./aisleWords";
import { CONTAINER_UNITS } from "./containerSize";
import { UNIT_WORDS as KEY_UNITS } from "./ingredientKey";
import { EXTRA_UNITS, UNIT_ABBREVIATIONS, UNIT_FORMS } from "./units";

const fold = (w: string) => normalize(w.replace(/['’`´]/g, ""));
const folded = (...lists: string[][]) => new Set(lists.flat().map(fold));

/** Small words that may follow an `AFTER_END` word ("Eier sind alle leider", "Eier sind alle schon weg"). */
const TRAILING = folded([
  "leider",
  "schon",
  "jetzt",
  "mehr",
  "nun",
  "wohl",
  "auch",
  "now",
  "already",
  "anymore",
  "again",
]);

/** Words of a sentence about the speaker, not about food: pronouns, verbs, small words. */
const SENTENCE = folded(
  ["ich", "wir", "du", "hab", "habe", "haben", "hatte", "hätte", "hatten", "noch", "da", "hier", "dazu", "daheim"],
  [
    "übrig",
    "hat",
    "herum",
    "liegen",
    "liegt",
    "stehen",
    "steht",
    "gibt",
    "es",
    "ist",
    "sind",
    "war",
    "wäre",
    "gerade",
    "grad",
    "jetzt",
  ],
  ["aktuell", "momentan", "auch", "außerdem", "dann", "also", "ähm", "äh", "halt", "eben", "mal", "bitte", "kann"],
  ["rezept", "rezepte", "idee", "ideen", "vorschlag", "heute", "abend", "mittag", "nur", "sonst", "soll", "up"],
  ["vielleicht", "eigentlich", "ja", "genau", "ok", "okay", "so", "was", "irgendwas", "zuhause", "kühlschrank"],
  ["i", "ive", "im", "we", "you", "have", "has", "had", "got", "still", "left", "leftover", "leftovers", "remaining"],
  ["over", "there", "theres", "is", "are", "was", "were", "it", "its", "just", "only", "maybe", "perhaps"],
  ["um", "uh", "well", "yes", "please", "recipe", "recipes", "idea", "ideas", "today", "tonight", "dinner", "lunch"],
  ["something", "anything", "what", "home", "fridge", "pantry", "cupboard", "kitchen", "now", "right"],
  ["currently", "took", "take", ...TRAILING],
);

/** What the user wants to cook: the piece says nothing about what is at home and is left out. */
const WANT = folded(
  ["möchte", "möchten", "will", "wollen", "würde", "würden", "gern", "gerne", "kochen", "backen", "machen"],
  ["want", "wants", "would", "wanna", "make", "cook", "bake", "planning", "plan"],
);

/** What is needed or to buy: the opposite of "have", it acts like a negation. */
const NEED = folded(
  ["brauche", "brauchen", "braucht", "brauchte", "bräuchte", "benötige", "benötigen", "muss", "müssen", "suche"],
  ["suchen", "kaufen", "besorgen", "einkaufen", "holen", "need", "needs", "needed", "buy", "looking", "get"],
);

/** Negations that stand before what they cover ("keine Eier", "no eggs"); "nonemore" stands for "ran out of". */
const NEGATORS = folded(
  ["kein", "keine", "keinen", "keinem", "keiner", "keines", "nicht", "nichts", "weder", "no", "none", "not"],
  ["nothing", "neither", "dont", "doesnt", "havent", "hasnt", "isnt", "arent", "cant", "wont", "nonemore"],
);

/** "Alles ist alle", "everything is gone": a summing-up word covers every piece before it, also with "ist"/"is". */
const SUMMARY = folded(["alles", "beides", "beide", "both", "everything"]);
/** Words that follow what they cover ("Eier und Milch sind alle", "the eggs are gone"): they cover the pieces before. */
const AFTER = folded(["aufgebraucht", "verbraucht", "gone", "empty", "finished", "used"]);
/** The same, but only at the end of a piece, where only small words follow: "Die Milch ist aus", "Eier sind alle", "Milk is out". */
const AFTER_END = folded(["alle", "aus", "weg", "out", "off", "abgelaufen", "leer"]);
/** Words that end what a "mit"/"with" names in a question ("with chicken if I have no rice"). */
const CONJUNCTION = folded(["if", "when", "because", "wenn", "falls", "weil", "ob", "but"]);

/** Both: "Mir fehlt Mehl und Zucker", "Eier und Milch fehlen". */
const MISSING = folded(["fehlt", "fehlen", "missing"]);

/** "ohne"/"without": what comes before them still counts, what follows does not. */
const WITHOUT = folded(["ohne", "without"]);

/** A piece with its own verb of having stops a negation or "gone" that reaches over it ("Nudeln habe ich, Eier sind alle"). */
const POSSESSION = folded(["habe", "hab", "haben", "hat", "gibt", "da", "have", "has", "got"]);
/** "sind"/"are": a piece with one is a statement of its own ("Im Kühlschrank sind noch Eier"), and "gone" does not reach over it. */
const BEING_PLURAL = folded(["sind", "waren"], ["are", "were"]);
/** Words that make a piece a statement of its own although it has no verb of having ("ist noch Käse", "there's rice", "liegen Eier"). */
const STATING = folded(["noch", "übrig", "liegen", "liegt", "stehen", "steht"], ["still", "left", "there", "theres"]);
/** "ist"/"is": a "gone" with one is about the one name before it ("Milch ist alle"), not about a list ("Eier und Milch sind alle"). */
const BEING_SINGULAR = folded(["ist", "war"], ["is", "was"]);
/** Words of an amount that make a negation say nothing about a name ("nicht viel", "not much"). */
const MUCH = folded(["viel", "viele", "much", "many", "mehr", "lot", "lots", "enough", "genug"]);
/** "Was kann ich mit Eiern kochen?": the words after "mit" are what is at home. */
const QUESTION = /\b(?:was\s+(?:kann|könnte|soll)\s+ich|what\s+(?:can|could|should)\s+i)\b/iu;
const WITH_WORD = /\s(?:mit|with)\s/iu;

/** Everything that decides a piece and is no part of a name. */
const MARKERS = new Set([...WANT, ...NEED, ...NEGATORS, ...AFTER, ...AFTER_END, ...MISSING, ...WITHOUT]);

/** Articles, number words, filler and packaging: words of an amount. */
const AMOUNT = folded(
  AMOUNT_WORDS,
  FILLER_WORDS,
  MEASURE_WORDS,
  MEASURE_ABBREVIATIONS,
  PACKAGING_WORDS,
  TIN_UNITS,
  CONTAINER_UNITS,
);

/** Units of an amount; dropped in front of a name ("500 g Mehl", "2 cloves garlic"), at the end only for "cloves" and "Zehen". */
const UNIT_WORDS = new Set([...KEY_UNITS, ...folded(Object.keys(UNIT_FORMS), EXTRA_UNITS)]);
/** Units that are also a thing of their own when they stand last ("I have cloves"). */
const NOUN_UNITS = folded(["clove", "cloves", "zehe", "zehen"]);

/** Where an ingredient name ends: prepositions and words of use ("Tomaten aus der Dose", "beef for the burgers"). */
const PREPOSITION_WORDS = folded(PREPOSITIONS, USE_WORDS);

const NUMBER = /^[\d½¼¾⅓⅔][\d.,/½¼¾⅓⅔-]*[\p{L}]{0,3}$/u;

/** Words that say where the things are ("im Kühlschrank", "at home", "out of the freezer"), with their small words in front. */
const PLACE =
  /(^|[^\p{L}])(?:(?:im|in|auf|aus|zu|at|in the|from the|from my|in my|out of)\s+)?(?:(?:dem|der|den|the|my|meinem|meinen)\s+)?(?:zu hause|zuhause|daheim|at home|kühlschrank|kuehlschrank|vorratsschrank|vorrat|gefrierschrank|gefrierfach|tiefkühlfach|fridge|freezer|pantry|cupboard)(?!\p{L})/giu;

/** Phrases without an item, taken out first ("ich weiß nicht", "not sure"), and phrases that are one word ("ran out of"). */
const NO_ITEM = /\b(?:weiß\s+(?:ich\s+)?nicht|keine\s+ahnung|not\s+sure|no\s+idea|(?:do\s?n['’]?t|dont)\s+know)\b/giu;
/** "Milch muss weg", "has to go", "need to use up": something that is there and must be used. */
const MUST_GO =
  /\b(?:muss|müssen|must|(?:has|have|needs?)\s+to)\s+(?:weg|(?:verbraucht|aufgebraucht|gegessen)\s+werden|(?:be\s+)?(?:used|eaten)(?:\s+up)?|use\s+(?:it\s+|them\s+)?up|go)\b/giu;
const RAN_OUT = /\b(?:ran|run|running|are|is|am|i['’]?m|we['’]?re|have|has|had)\s+out\s+of\b/giu;
const GET_MORE = /\b(?:get|pick\s+up|grab)\s+more\b/giu;
/** Abbreviations with a period: it ends no sentence ("2 EL. Mehl", "3 Stk. Eier", "ca. 500 g", "gestr. TL"). */
const ABBREVIATION = new RegExp(
  `\\b(${[...UNIT_ABBREVIATIONS, ...MEASURE_ABBREVIATIONS, "ca", "evtl", "ggf", "bzw", "etc", "dr", "msp"].join("|")})\\.(?=\\s|$)`,
  "giu",
);
const LATIN = /\b(?:z\.\s?b\.|e\.\s?g\.|i\.\s?e\.)/giu;

/** What ends a piece: comma, semicolon, "&", "+", "/", "und"/"and", also "sowie", "oder"/"or". */
const JOIN = /(\s*[,;&+/]\s*|\s+(?:und|and|sowie|plus|oder|or|dann|then)\s+)/iu;
/** The joins that add to a list ("Eier und Butter"), unlike a comma, which may start a new subject. */
const ADDS = new Set(["&", "+", "und", "and", "sowie", "plus"]);
/** What ends a clause, and with it a negation. */
const RESET = /\s+(?:aber|but|jedoch|however|sondern|dafür|nur|only|instead|stattdessen|though|although|obwohl)\s+/iu;

const tokensOf = (text: string) => text.split(/\s+/).filter(Boolean);

type Kind = "plain" | "want" | "not" | "after" | "missing" | "without";

const wordOf = (t: string) => fold(t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""));

/** Does a word of the end of a piece ("ist alle") stand at the end, with only small words after it? */
const atEnd = (words: string[], i: number) =>
  words.slice(i + 1).every((w) => TRAILING.has(w) || AFTER_END.has(w) || SENTENCE.has(w));

/** What a piece is: its first deciding word. */
function kindOf(text: string): {
  kind: Kind;
  at: number;
  possession: boolean;
  much: boolean;
  stated: boolean;
  singular: boolean;
  summary: boolean;
} {
  const words = tokensOf(text).map(wordOf);
  const at = words.findIndex((w, i) => MARKERS.has(w) && (!AFTER_END.has(w) || atEnd(words, i)));
  const possession = words.some((w) => POSSESSION.has(w));
  const much = words.some((w) => MUCH.has(w));
  const stated = words.some((w) => BEING_PLURAL.has(w) || STATING.has(w));
  const singular = words.some((w) => BEING_SINGULAR.has(w) || w === "fehlt");
  // "All" sums up only in front ("all of it", "all gone"); in "the milk is all gone" it only strengthens.
  const summary = words.some((w, i) => SUMMARY.has(w) || (w === "all" && (i === 0 || words[i + 1] === "of")));
  if (at < 0) return { kind: "plain", at, possession, much, stated, singular, summary };
  const w = words[at];
  const kind: Kind = WANT.has(w)
    ? "want"
    : WITHOUT.has(w)
      ? "without"
      : AFTER.has(w) || AFTER_END.has(w)
        ? "after"
        : MISSING.has(w)
          ? "missing"
          : "not";
  return { kind, at, possession, much, stated, singular, summary };
}

const trimmed = (t: string) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * The ingredient name of a piece: its words up to the first preposition or word of use ("Tomaten aus der Dose",
 * "Tortellini mit Spinat", "beef for the burgers"; one in front is dropped), without sentence, amount, packaging and
 * deciding words. The end is found on the words as they are, before any is dropped. `stopAtMarker`: it also ends at a
 * negation, a need or a conjunction ("chicken if I have no rice").
 */
function nameIn(text: string, stopAtMarker = false): string {
  const tokens = tokensOf(text);
  const kept: string[] = [];
  let measured = false;
  for (const [i, t] of tokens.entries()) {
    const w = wordOf(t);
    if (!w) continue;
    if ((w === "of" || w === "von") && measured) continue; // "a pack of spaghetti", "eine Packung von den Spaghetti"
    if (PREPOSITION_WORDS.has(w)) {
      if (kept.length) break;
      continue;
    }
    if (stopAtMarker && (CONJUNCTION.has(w) || NEGATORS.has(w) || NEED.has(w) || WITHOUT.has(w) || MISSING.has(w)))
      break;
    const unit = UNIT_WORDS.has(w) && !(i === tokens.length - 1 && NOUN_UNITS.has(w));
    if (MARKERS.has(w) || SENTENCE.has(w) || AMOUNT.has(w) || NUMBER.test(trimmed(t)) || unit) {
      measured = true;
    } else {
      measured = false;
      kept.push(trimmed(t));
    }
  }
  return kept.join(" ");
}

interface Piece {
  text: string;
  /** The piece is not "there": negated, needed, gone or wanted. */
  out: boolean;
  /** The piece has a verb of having of its own. */
  possession: boolean;
  /** The piece says "sind"/"are", "noch"/"still" or "there's": a statement of its own that "gone" does not reach over. */
  stated: boolean;
  /** The piece was added to the one before with "und"/"and", "&" or "+", not with a comma: it belongs to that list. */
  joined: boolean;
}

/** Is piece `j` a statement of its own, or an addition to one with "und", that a "gone" at piece `t` does not reach over? */
function standsApart(pieces: Piece[], j: number, t: number, start: number, joinedT: boolean): boolean {
  // The "und" list the "gone" piece belongs to ("Milch und Mehl sind alle") is no addition to a statement before it.
  let head = t;
  if (joinedT) for (head = t - 1; head > start && pieces[head].joined; head--);
  for (let k = j; k >= start; k--) {
    if (pieces[k].possession || pieces[k].stated) return true;
    if (!pieces[k].joined || k >= head) return false;
  }
  return false;
}

/**
 * The pieces of one clause. A negation or need goes on over the pieces after it, and "gone" reaches back over the pieces
 * before it; both stop at a piece with a verb of having of its own ("Nudeln habe ich, Eier sind alle"). For "gone" a
 * statement without such a verb counts too ("sind"/"are", "noch"/"still", "there's", "liegen"), together with what
 * "und" adds to it ("sind noch Eier und Butter, Milch und Mehl fehlen" keeps both). "Milch ist alle", "Milch fehlt" in
 * the singular drop only their own piece after a statement that is not gone itself, a bare list ("Eier und Milch ist
 * alle") and a summing-up word ("beides", "everything") still reach all the way. A piece without a name does not end it
 * ("äh", "um"); one that says "I do not have" without a name goes on ("Was ich nicht habe, sind Eier"), "nicht viel"
 * does not. "Gone" without a name ("das ist alle", "it's gone") is about the last named piece before it, also in an
 * earlier clause. In a question ("Was kann ich mit Eiern kochen?") what "mit"/"with" names, and the plain pieces and
 * wishes after it, are at home, until a negation, a need or a "gone" ends it.
 */
function clausePieces(clause: string, out: Piece[]): void {
  const start = out.length;
  const asking = QUESTION.test(clause);
  let carry = false;
  let withOpen = false;
  const parts = clause.split(JOIN);
  for (let n = 0; n < parts.length; n += 2) {
    const text = parts[n];
    const joined = n > 0 && ADDS.has(parts[n - 1].trim().toLowerCase());
    const { kind, at, possession, much, stated, singular, summary } = kindOf(text);
    const named = nameIn(text) !== "";
    if (kind === "after" && !named && !summary) {
      for (let j = out.length - 1; j >= 0; j--)
        if (nameIn(out[j].text) !== "") {
          out[j].out = true;
          break;
        }
    } else if (kind === "after" || kind === "missing") {
      // "Milch ist alle", "Milch fehlt" are about that one name, but only after a statement of its own in the clause
      // that is still true ("sind noch Eier und Butter, Milch ist alle"); a bare list stays one ("Eier und Milch ist
      // alle", as spoken) and so does a summing-up word ("beides ist alle"). "Sind alle" and "fehlen" always reach back.
      const anchored = out.slice(start).some((p) => (p.possession || p.stated) && !p.out);
      // An "und" piece in the singular ("Eier, Milch und Butter ist alle") is part of a list and stays conservative: it
      // reaches over every piece of the clause, also over statements, rather than count something falsely as there.
      const own = singular && anchored && !summary && !joined;
      const listed = singular && joined && !summary;
      for (
        let j = out.length - 1;
        !own && j >= start && (listed || !standsApart(out, j, out.length, start, joined));
        j--
      )
        out[j].out = true;
      // The same thing named in an earlier clause ("... mit Milch kochen, aber Milch ist alle") is gone too.
      if (named) for (const p of out) if (fold(nameIn(p.text)) === fold(nameIn(text))) p.out = true;
    }
    const withAt = asking && WITH_WORD.test(` ${text} `) && (kind === "want" || kind === "plain");
    if (withAt) withOpen = true;
    const piece = { possession, stated, joined };
    if (withAt && kind === "want") {
      // Only what stands after "mit"/"with", up to a negation, a need or "if".
      const tail = text.replace(/^.*?(?:^|\s)(?:mit|with)\s/iu, "");
      out.push({ text: nameIn(tail, true), out: false, ...piece });
    } else if (kind === "want") {
      out.push({ text, out: !withOpen, ...piece });
    } else if (kind === "without") {
      // "Nudeln ohne Ei": the noodles are there, the egg is not, and what follows stays under it.
      out.push({ text: tokensOf(text).slice(0, at).join(" "), out: carry, ...piece });
      carry = true;
    } else if (kind === "plain") {
      if (possession) carry = false;
      out.push({ text, out: carry, ...piece });
    } else {
      withOpen = false;
      out.push({ text, out: true, ...piece });
      if (kind !== "after") carry = named || (possession && !much);
    }
  }
}

/** The pieces of a sentence in order, each marked as out or not. */
function piecesOf(sentence: string): Piece[] {
  const all: Piece[] = [];
  for (const clause of sentence.split(RESET)) clausePieces(clause, all);
  return all;
}

/** Longest list of items read from one text; more is not what somebody says to a phone. */
export const MAX_ITEMS = 60;
/** The text is cut before it is read; a dictated list is far shorter. */
export const MAX_TEXT = 4000;

/**
 * The items named in a free text, in order, each once and written as typed ("Tomaten", "Spaghetti", "Sahne").
 * Items that are negated, needed, gone or wanted and sentence words are left out; a piece of one letter is no item.
 */
export function haveItems(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const prepared = text
    .slice(0, MAX_TEXT)
    .replace(LATIN, " ")
    .replace(ABBREVIATION, "$1 ")
    .replace(NO_ITEM, " ")
    .replace(PLACE, "$1 ")
    .replace(MUST_GO, " ")
    .replace(RAN_OUT, " nonemore ")
    .replace(GET_MORE, " buy ");
  for (const sentence of prepared.split(/[.!?\n]+(?=\s|$)|\n+/u)) {
    for (const piece of piecesOf(sentence)) {
      if (piece.out) continue;
      const name = nameIn(piece.text);
      const key = fold(name);
      if (name.length < 2 || seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
  }
  return out.slice(0, MAX_ITEMS);
}

/**
 * Is the text one run of words without any separator ("tomaten zwiebeln eier")? Only then its words may be taken one by
 * one; a name of several words that stands between separators ("cream cheese, olive oil") is never split.
 */
export function isLoose(text: string, items: readonly string[]): boolean {
  return items.length === 1 && !/[,;&+/\n]|\s(?:und|and|oder|or|sowie|plus|dann|then)\s/iu.test(text);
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

/** The words of the user's recipes, prepared once: the candidates of a typo grouped by their first letter. */
export interface Vocabulary {
  has: (w: string) => boolean;
  byLetter: Map<string, string[]>;
}

export function makeVocabulary(known: ReadonlySet<string>): Vocabulary {
  const byLetter = new Map<string, string[]>();
  for (const k of known) if (k.length >= MIN_TYPO_LENGTH) byLetter.set(k[0], [...(byLetter.get(k[0]) ?? []), k]);
  return { has: (w) => known.has(w), byLetter };
}

/**
 * Typos in what was typed, corrected only to a word of the user's own recipes (words as `ingredientKey` writes them): a
 * word of six letters or more that is no known word, one letter away from exactly one known word that starts with the
 * same letter. `keep`: words that must stay as they are (kind changers and products).
 */
export function correctTypos(have: string[][], vocab: Vocabulary, keep: ReadonlySet<string>): string[][] {
  const fix = (w: string): string => {
    if (w.length < MIN_TYPO_LENGTH || vocab.has(w) || keep.has(w)) return w;
    const near = (vocab.byLetter.get(w[0]) ?? []).filter((k) => oneApart(k, w));
    return near.length === 1 ? near[0] : w;
  };
  return have.map((words) => words.map(fix));
}
