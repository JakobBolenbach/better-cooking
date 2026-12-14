// Word lists and patterns of the free text of "What can I cook?" (#249), read by src/haveText.ts.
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

export const fold = (w: string) => normalize(w.replace(/['’`´]/g, ""));
export const folded = (...lists: string[][]) => new Set(lists.flat().map(fold));

/** Fillers that may follow a closing word of a gone piece ("Milch ist weg jetzt"); see `closesItself`. Closing words: `CLOSERS`. */
export const TRAILING = folded([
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

/** Words that may start a further statement ("außerdem", "besides", "dann"); `cutFurther` cuts at them only between two plain pieces. */
export const FURTHER = "außerdem|ausserdem|zudem|zusätzlich|zusaetzlich|weiterhin|dann|then|besides|as\\s+well\\s+as";

/** Words of a sentence about the speaker, not about food: pronouns, verbs, small words. */
export const SENTENCE = folded(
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
  [
    "aktuell",
    "momentan",
    "auch",
    "außerdem",
    "ausserdem",
    "zudem",
    "zusätzlich",
    "zusaetzlich",
    "ebenso",
    "genauso",
    "ebenfalls",
    "weiterhin",
    "besides",
    "dann",
    "also",
    "ähm",
    "äh",
    "halt",
    "eben",
    "mal",
    "bitte",
    "kann",
  ],
  ["rezept", "rezepte", "idee", "ideen", "vorschlag", "heute", "abend", "mittag", "nur", "sonst", "soll", "up"],
  ["vielleicht", "eigentlich", "ja", "genau", "ok", "okay", "so", "was", "irgendwas", "zuhause", "kühlschrank"],
  ["i", "ive", "im", "we", "you", "have", "has", "had", "got", "still", "left", "leftover", "leftovers", "remaining"],
  ["over", "there", "theres", "is", "are", "was", "were", "it", "its", "just", "only", "maybe", "perhaps"],
  ["um", "uh", "well", "yes", "please", "recipe", "recipes", "idea", "ideas", "today", "tonight", "dinner", "lunch"],
  [
    "something",
    "anything",
    "what",
    "whats",
    "shop",
    "shopping",
    "home",
    "fridge",
    "pantry",
    "cupboard",
    "kitchen",
    "now",
    "right",
  ],
  ["currently", "took", "take", "seit", "bei", "since", "yesterday", "gestern", "wieder", ...TRAILING],
);

/** Articles that open a noun phrase: "aus" in front of one is a preposition ("Tomaten aus der Dose"), not "is out". */
export const DETERMINERS = folded(
  ["der", "die", "das", "dem", "den", "des", "ein", "eine", "einer", "einem", "einen"],
  ["the", "a", "an", "my", "meinem", "meiner", "meinen"],
);

/**
 * Words that open a time, place or purpose phrase after a gone marker ("aus seit dem Wochenende", "alle bei Oma",
 * "out for the weekend"). The marker counts whatever noun follows. Kept short on purpose: a miss is better than a false
 * "there", but a longer list would hide names ("chicken out for the burgers" reads as gone, which is the safe side).
 */
export const GONE_LEAD = folded(["seit", "bei", "für", "wegen", "bis"], ["since", "for", "at", "until", "because"]);

/** What the user wants to cook: the piece says nothing about what is at home and is left out. */
export const WANT = folded(
  ["möchte", "möchten", "will", "wollen", "würde", "würden", "gern", "gerne", "kochen", "backen", "machen"],
  ["want", "wants", "would", "wanna", "make", "cook", "bake", "planning", "plan"],
);

/** What is needed or to buy: the opposite of "have", it acts like a negation. */
export const NEED = folded(
  ["brauche", "brauchen", "braucht", "brauchte", "bräuchte", "benötige", "benötigen", "muss", "müssen", "suche"],
  ["suchen", "kaufen", "besorgen", "einkaufen", "holen", "need", "needs", "needed", "buy", "looking", "get"],
);

/** Negations that stand before what they cover ("keine Eier", "no eggs"); "nonemore" stands for "ran out of". */
export const NEGATORS = folded(
  ["kein", "keine", "keinen", "keinem", "keiner", "keines", "nicht", "nichts", "weder", "no", "none", "not"],
  ["nothing", "neither", "dont", "doesnt", "havent", "hasnt", "isnt", "arent", "cant", "wont", "nonemore"],
);

/** "Alles ist alle", "everything is gone": a summing-up word covers every piece before it, also with "ist"/"is". */
export const SUMMARY = folded(["alles", "beides", "beide", "both", "everything"]);
/** Words that follow what they cover ("Eier und Milch sind alle", "the eggs are gone"): they cover the pieces before. */
export const AFTER = folded(["aufgebraucht", "verbraucht", "gone", "empty", "finished", "used"]);
/** The same, but only at the end of a piece, where only small words follow: "Die Milch ist aus", "Eier sind alle", "Milk is out". */
export const AFTER_END = folded(["alle", "aus", "weg", "out", "off", "abgelaufen", "leer"]);
/** Words that end what a "mit"/"with" names in a question ("with chicken if I have no rice"). */
export const CONJUNCTION = folded(["if", "when", "because", "wenn", "falls", "weil", "ob", "but"]);

/** Both: "Mir fehlt Mehl und Zucker", "Eier und Milch fehlen". */
export const MISSING = folded(["fehlt", "fehlen", "missing"]);

/** "ohne"/"without": what comes before them still counts, what follows does not. */
export const WITHOUT = folded(["ohne", "without"]);

/** A piece with its own verb of having stops a negation or "gone" that reaches over it ("Nudeln habe ich, Eier sind alle"). */
export const POSSESSION = folded(["habe", "hab", "haben", "hat", "gibt", "da", "have", "has", "got"]);
/** "sind"/"are": a piece with one is a statement of its own ("Im Kühlschrank sind noch Eier"), and "gone" does not reach over it. */
export const BEING_PLURAL = folded(["sind", "waren"], ["are", "were"]);
/** Words that make a piece a statement of its own although it has no verb of having ("ist noch Käse", "there's rice", "liegen Eier"). */
export const STATING = folded(
  ["noch", "übrig", "liegen", "liegt", "stehen", "steht"],
  ["still", "left", "there", "theres"],
);
/** Words that close a statement after its marker without naming anything: "Milch fehlt mir", "the milk is gone too". */
export const CLOSERS = folded(
  ["mir", "uns", "auch", "komplett", "leider", "völlig"],
  ["me", "us", "too", "also", "completely", "totally", "unfortunately"],
);
/** The words of an elliptic addition ("die Milch auch", "the milk too", "the milk as well"): the piece follows the statement before it. */
export const ALSO = folded(["auch", "ebenfalls", "ebenso", "genauso"], ["too", "also", "well"]);
/** "ist"/"is": a "gone" with one is about the one name before it ("Milch ist alle"), not about a list ("Eier und Milch sind alle"). */
export const BEING_SINGULAR = folded(["ist", "war"], ["is", "was"]);
/** Words of an amount that make a negation say nothing about a name ("nicht viel", "not much"). */
export const MUCH = folded(["viel", "viele", "much", "many", "mehr", "lot", "lots", "enough", "genug"]);
/** "Was kann ich mit Eiern kochen?": the words after "mit" are what is at home. */
export const QUESTION = /\b(?:was\s+(?:kann|könnte|soll)\s+ich|what\s+(?:can|could|should)\s+i)\b/iu;
export const WITH_WORD = /\s(?:mit|with)\s/iu;

/** The markers that say something is not there or not wanted: a text with one is never read as a loose run. */
export const NEGATING = new Set([...NEGATORS, ...AFTER, ...AFTER_END, ...MISSING, ...NEED, ...WITHOUT]);
/** Everything that decides a piece and is no part of a name. */
export const MARKERS = new Set([...WANT, ...NEED, ...NEGATORS, ...AFTER, ...AFTER_END, ...MISSING, ...WITHOUT]);

/** Articles, number words, filler and packaging: words of an amount. */
export const AMOUNT = folded(
  AMOUNT_WORDS,
  FILLER_WORDS,
  MEASURE_WORDS,
  MEASURE_ABBREVIATIONS,
  PACKAGING_WORDS,
  TIN_UNITS,
  CONTAINER_UNITS,
);

/** Units of an amount; dropped in front of a name ("500 g Mehl", "2 cloves garlic"), at the end only for "cloves" and "Zehen". */
export const UNIT_WORDS = new Set([...KEY_UNITS, ...folded(Object.keys(UNIT_FORMS), EXTRA_UNITS)]);
/** Units that are also a thing of their own when they stand last ("I have cloves"). */
export const NOUN_UNITS = folded(["clove", "cloves", "zehe", "zehen"]);

/** Where an ingredient name ends: prepositions and words of use ("Tomaten aus der Dose", "beef for the burgers"). */
export const PREPOSITION_WORDS = folded(PREPOSITIONS, USE_WORDS);

export const NUMBER = /^[\d½¼¾⅓⅔][\d.,/½¼¾⅓⅔-]*[\p{L}]{0,3}$/u;

/** Words that say where the things are ("im Kühlschrank", "at home", "out of the freezer"), with their small words in front. */
export const PLACE =
  /(^|[^\p{L}])(?:(?:im|in|auf|aus|zu|at|in the|from the|from my|in my|out of)\s+)?(?:(?:dem|der|den|the|my|meinem|meinen)\s+)?(?:zu hause|zuhause|daheim|at home|kühlschrank|kuehlschrank|vorratsschrank|vorrat|gefrierschrank|gefrierfach|tiefkühlfach|fridge|freezer|pantry|cupboard)(?!\p{L})/giu;

/** Phrases without an item, taken out first ("ich weiß nicht", "not sure"), and phrases that are one word ("ran out of"). */
export const NO_ITEM =
  /\b(?:weiß\s+(?:ich\s+)?nicht|keine\s+ahnung|not\s+sure|no\s+idea|(?:do\s?n['’]?t|dont)\s+know)\b/giu;
/** "Milch muss weg", "has to go", "need to use up": something that is there and must be used. */
export const MUST_GO =
  /\b(?:muss|müssen|must|(?:has|have|needs?)\s+to)\s+(?:weg|(?:verbraucht|aufgebraucht|gegessen)\s+werden|(?:be\s+)?(?:used|eaten)(?:\s+up)?|use\s+(?:it\s+|them\s+)?up|go)\b/giu;
/** "I need to go shopping", "I have to go to the store": something to buy, not something that must go; read as "buy". */
export const NEED_GO = /\b(?:must|(?:has|have|needs?)\s+to)\s+go(?=\s+(?:shopping|to|out)\b)/giu;
export const RAN_OUT = /\b(?:ran|run|running|are|is|am|i['’]?m|we['’]?re|have|has|had)\s+out\s+of\b/giu;
/** "Eier habe ich ebenso wenig wie Milch", "Eier habe ich genauso wenig": a negation, "not"; not "genauso wenig Zucker wie Salz". */
export const AS_LITTLE = /\b(?:(?:ebenso|genauso|ebenfalls)\s+wenig|ebensowenig)(?=\s+wie\b|\s*(?:[,;.!?]|$))/giu;
export const GET_MORE = /\b(?:get|pick\s+up|grab)\s+more\b/giu;
/** Abbreviations with a period: it ends no sentence ("2 EL. Mehl", "3 Stk. Eier", "ca. 500 g", "gestr. TL"). */
export const ABBREVIATION = new RegExp(
  `\\b(${[...UNIT_ABBREVIATIONS, ...MEASURE_ABBREVIATIONS, "ca", "evtl", "ggf", "bzw", "etc", "dr", "msp"].join("|")})\\.(?=\\s|$)`,
  "giu",
);
export const LATIN = /\b(?:z\.\s?b\.|e\.\s?g\.|i\.\s?e\.)/giu;

/** The words that join with "und"-like meaning: they add to a list ("Eier und Butter"), unlike a comma. */
const ADD_WORDS = "und|and|sowie|plus";
/** The base join words; `JOIN`, `HAS_JOIN` and `ADDS_LEAD` are made from them. */
const JOIN_WORDS = `${ADD_WORDS}|oder|or`;
/** What ends a piece: comma, semicolon, "&", "+", "/", "und"/"and", also "sowie", "oder"/"or". */
export const JOIN = new RegExp(`(\\s*[,;&+/]\\s*|\\s+(?:${JOIN_WORDS})\\s+)`, "iu");
/** The same words for a quick test: does a text have a separator of its own (`isLoose`)? */
export const HAS_JOIN = new RegExp(`[,;&+/\\n]|\\s(?:${JOIN_WORDS}|${FURTHER})\\s`, "iu");
/** The joins that add to a list ("Eier und Butter"), unlike a comma, which may start a new subject. */
export const ADDS = new Set(["&", "+", ...ADD_WORDS.split("|")]);
/** A piece that starts with such a join: the join stood after a comma ("Eier, Milch, und Butter"). */
export const ADDS_LEAD = new RegExp(`^(?:${ADD_WORDS})\\s+`, "iu");
/** Marks a place phrase that stood between two words; a no-break space, so word patterns see it as a space. */
export const PLACE_MARK = "\u00a0";
/** Words and the place mark that may start a further statement; see `cutFurther` in src/haveName.ts. */
export const FURTHER_CUT = new RegExp(`(?:(?:^|\\s)\\s*(?:${FURTHER}|${PLACE_MARK}))+(?=\\s|$)`, "iu");
/** What ends a clause, and with it a negation. */
export const RESET =
  /\s+(?:aber|but|jedoch|however|sondern|dafür|nur|only|instead|stattdessen|though|although|obwohl)\s+/iu;
