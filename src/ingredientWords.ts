// Word lists and patterns shared by the places that read ingredient text: amounts (quantities.ts), step matching
// (cooking.ts) and ingredient identity (ingredientKey.ts), so none of them keeps its own copy.

/** Lower case, ß → ss, umlauts and accents to the base letter, ae/oe/ue like ä/ö/ü. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u");
}

/** Words that say how an amount is measured ("gestr. TL", "gehäufter EL", "level tsp"): base forms, endings follow. */
export const MEASURE_WORDS = ["gestrichen", "gehäuft", "level", "heaped"];
/** Abbreviations of measure words, written with a period ("gestr.", "geh."). */
export const MEASURE_ABBREVIATIONS = ["gestr", "geh"];

/** First letter in both cases, for patterns that stay case sensitive elsewhere. */
const either = (w: string) => `[${w[0].toUpperCase()}${w[0]}]${w.slice(1)}`;

/** Pattern (source) for one measure word in front of a unit. */
export const MEASURE = `(?:${[
  ...MEASURE_ABBREVIATIONS.map((a) => `${either(a)}\\.`),
  ...MEASURE_WORDS.map((w) => `${either(w)}(?:e[rnms]?)?`),
].join("|")})(?!\\p{L})`;

/** Words that say nothing about the ingredient ("etwas Mehl", "some salt", "Mehl Type 405"). */
export const FILLER_WORDS = ["etwas", "some", "ca", "about", "type", "typ"];

/** Articles and words of an amount, German and English: "ein paar", "eine halbe", "a couple of", "two". */
export const AMOUNT_WORDS = [
  ...["ein", "eine", "einen", "einem", "einer", "eines", "der", "die", "das", "den", "dem", "des", "a", "an", "the"],
  ...["mein", "meine", "meinen", "meiner", "meinem", "my", "our", "any", "paar", "bisschen", "bissl", "bisserl"],
  ...["wenig", "wenige", "einige", "mehrere", "viele", "viel", "ganz", "ganze", "ganzen", "ganzes", "dutzend"],
  ...["halb", "halbe", "halber", "halbes", "halben", "viertel", "anderthalb", "eineinhalb", "rund", "ungefähr"],
  ...["few", "couple", "several", "many", "lot", "lots", "plenty", "little", "bit", "half", "quarter", "dozen"],
  ...["approximately", "roughly", "more", "less", "around", "circa", "etwa"],
  ...["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"],
  ...["zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"],
];

/** Packaging and portions that are never the ingredient ("eine Packung", "a bunch of", "a slice of"); tins and jars: `TIN_UNITS`. */
export const PACKAGING_WORDS = [
  ...["packung", "packungen", "pack", "packs", "packet", "packets", "päckchen", "becher", "bund", "bündel"],
  ...["flasche", "flaschen", "tüte", "tüten", "beutel", "schachtel", "netz", "tube", "tuben", "kiste", "karton"],
  ...["bottle", "bottles", "bag", "bags", "box", "boxes", "bunch", "bunches", "carton", "tub", "bowl", "handvoll"],
  ...["handful", "scheibe", "scheiben", "slice", "slices", "stück", "stücke", "piece", "pieces", "rest", "reste"],
  ...["restchen", "loaf", "loaves", "laib"],
];

/** Words that lead a size in brackets ("(à 400 g)", "(je 400 g)", "(each 14 oz)", "(ca. 400 g)"): not part of the size. */
export const SIZE_LEAD_WORDS = ["à", "je", "each", "ca", "about"];

/** Words that start an example, not a kind of the ingredient ("Nudeln, z. B. Pappardelle", "pasta such as penne"): dropped for the identity and the buy name. */
export const EXAMPLE_WORDS = [
  "statt",
  "anstatt",
  "z. B.",
  "zB",
  "z.B.",
  "e.g.",
  "such as",
  "zum Beispiel",
  "for example",
  "instead of",
];

/** Words that start an alternative the buyer may take instead ("..., ersatzweise normale Walnusskerne"): not part of the identity, kept for the buy name. */
export const ALTERNATIVE_WORDS = ["ersatzweise", "alternativ", "wahlweise", "alternatively", "laut Quelle"];

/** Articles after a preposition that make it a container or a source ("aus dem Glas", "from a jar"), see `countedTail` in src/ingredientKey.ts. */
export const ARTICLE_WORDS = ["dem", "der", "den", "des", "einem", "einer", "einen", "eines", "the", "a", "an"];

/** A percent value with the word "Fett" behind it ("3,5 % Fett"): it belongs to the fat level, not to a word of the name. */
export const FAT_PERCENT = /\d+(?:[.,]\d+)?\s*%(?:\s*fett)?/giu;

/** From the first of these words on, a text is a use, not part of the ingredient: "Salz nach Geschmack", "oil for frying". "von" and "aus" are not here: "Saft von Orangen". */
export const USE_WORDS = ["zum", "zur", "zu", "für", "fürs", "nach", "to", "for", "as", "plus", "pro", "per", "je"];

/** Containers a product is sold in; for most things one tells another product apart ("Tomaten, aus der Dose", "Gurken, im Glas"). */
export const CONTAINER_WORDS = [
  "dose",
  "dosen",
  "glas",
  "gläser",
  "can",
  "cans",
  "tin",
  "jar",
  "jars",
  "konserve",
  "tube",
  "flasche",
];

/** Things sold in a jar or bottle anyway: where they come from does not make another product ("Fond, aus dem Glas"). */
export const PACKAGED_WORDS = [
  "fond",
  "brühe",
  "bouillon",
  "stock",
  "broth",
  "sauce",
  "soße",
  "senf",
  "mustard",
  "ketchup",
  "essig",
  "vinegar",
];

/** Where the name of an ingredient ends ("Tomaten aus der Dose", "tomatoes in juice", "Thunfisch in Öl"). */
export const PREPOSITIONS = ["aus", "von", "vom", "mit", "im", "für", "zum", "zur", "of", "from", "with", "for", "in"];

/** Kitchen work and state without a product of its own: not part of the ingredient anywhere. */
export const NOISE_WORDS = [
  ...["gesiebt", "zimmerwarm", "weich", "geschmolzen", "zerlassen", "flüssig", "kalt", "warm", "lauwarm", "gekühlt"],
  ...["abgetropft", "aufgetaut", "gewaschen", "klein", "groß", "mittelgroß", "reif", "bio", "ca", "circa", "etwa"],
  ...["etwas", "evtl", "optional", "zimmertemperatur", "raumtemperatur", "softened", "melted", "sifted", "room"],
  ...["temperature", "cold", "lukewarm", "large", "small", "medium", "ripe", "packed", "organic", "thawed"],
  ...["washed", "drained", ...MEASURE_WORDS, ...MEASURE_ABBREVIATIONS],
];

/** Kitchen work that does not change what is bought: counts in front of the noun ("gehackte Zwiebeln"), ignored after a comma or in brackets. */
export const KITCHEN_WORDS = [
  ...["gehackt", "gewürfelt", "geschnitten", "gerieben", "geraspelt", "verquirlt", "zerkleinert", "gepresst"],
  ...["zerdrückt", "halbiert", "geputzt", "chopped", "diced", "minced", "beaten", "grated", "trimmed", "divided"],
  ...["entsaftet", "abgerieben", "juiced", "zested", "cubed", "halved", "quartered"],
];

/** Words that make another product: count everywhere, also as a prefix of a hyphenated word ("TK-Erbsen"). */
export const PRODUCT_WORDS = [
  ...["tk", "tiefgekühlt", "frozen", "gekocht", "cooked", "geschält", "peeled", "grob", "fein", "coarse", "fine"],
  ...["leicht", "gehobelt", "sliced", "crushed", "geräuchert", "smoked", "püriert", "entkernt", "frisch", "fresh"],
];

/** "fein gehackt", "thinly sliced": these words in front of a kitchen word are adverbs and fall away with it. */
export const ADVERB_WORDS = ["fein", "grob", "dünn", "thin", "thinly", "finely", "coarsely", "roughly"];

/** All words of state and preparation, for places that must not take them for an ingredient (steps in the cooking mode). */
export const STATE_WORDS = [...NOISE_WORDS, ...KITCHEN_WORDS, ...PRODUCT_WORDS, ...ADVERB_WORDS];

/**
 * Ingredients where preparation is only kitchen work (issue #69): in front of these nouns (and after a comma) the
 * words below are ignored, so "gehackte Zwiebeln" is "Zwiebeln" and "fein gehackte Petersilie" is "Petersilie".
 * Single words or two-word endings in the written form; plural and the synonym table (Mohrrübe, Küchenzwiebel) are
 * matched too. Kept short on purpose: a word is here only if the same thing is bought either way. Not here: Zitronen
 * (zest and juice are other products), Tomaten (gehackte Tomaten are a tin), Mandeln, Käse, Pilze, spices that are
 * also sold dried, ground or as seed (Ingwer, Koriander, Thymian, Rosmarin, Minze, Dill, Basilikum, Paprika: "frisch",
 * "gerieben" or "gehackt" may tell the products apart), and compounds (Frühlingszwiebel, Staudensellerie, Knoblauchpulver).
 *
 * - produce: vegetables, fruit and herbs that are bought fresh anyway. Ignored: KITCHEN_WORDS and WORK_WORDS (peeled,
 *   sliced, fresh). "frisch" is ignored here because nobody buys dried parsley or chives under the plain name.
 * - garlic: like produce, and crushing is kitchen work too (a clove is crushed, nothing else is bought).
 */
export const WORK_NOUNS: Record<"produce" | "garlic", string[]> = {
  produce: [
    ...["Zwiebel", "Schalotte", "Frühlingszwiebel", "Lauchzwiebel", "Petersilie", "Schnittlauch", "Koriandergrün"],
    ...["Karotte", "Möhre", "Sellerie", "Lauch", "Paprikaschote", "Zucchini", "Kartoffel", "Apfel"],
    ...["onion", "shallot", "scallion", "parsley", "chives", "cilantro", "carrot", "celery", "leek", "bell pepper"],
    ...["zucchini", "courgette", "potato", "apple"],
  ],
  garlic: ["Knoblauch", "Knoblauchzehe", "garlic"],
};

/** Product words that are only kitchen work in front of produce and garlic: peeled onions are onions, fresh is the default. */
export const WORK_WORDS = ["geschält", "gepellt", "gewürfelt", "frisch", "peeled", "sliced", "fresh"];

/** Crushing is kitchen work only for garlic ("zerdrückt" and "gepresst" are kitchen words anywhere). */
export const CRUSH_WORDS = ["zerstoßen", "crushed"];

/** Preparation of a bought thing that does not tell products apart for a search: optional in the buy name (src/buyName.ts). */
export const GROUND_WORDS = ["gemahlen", "ground"];

/** Water in a recipe: never bought, so never on the shopping list or in the plan (src/water.ts). Mineral water is a product and not here. */
export const WATER_NAMES = [
  "Wasser",
  "Leitungswasser",
  "Trinkwasser",
  "Eiswasser",
  "Salzwasser",
  "Kochwasser",
  "water",
];

/** Salt, pepper, water and cooking oil, as whole names: counted as at home by cook-from-home. */
export const BASIC_NAMES = [
  ...["Salz", "Meersalz", "Jodsalz", "Pfeffer", "Öl", "Olivenöl", "Rapsöl", "Sonnenblumenöl"],
  ...["Pflanzenöl", "Speiseöl", "neutrales Öl", "salt", "sea salt", "kosher salt", "pepper", "black pepper"],
  ...["white pepper", "oil", "olive oil", "vegetable oil", "neutral oil", "canola oil", "sunflower oil"],
  "cooking oil",
  ...WATER_NAMES,
];

/** German temperature and state words of a water, as stems ("heiß" for "heißes", "heißer", "heiße Wasser"). */
export const WATER_ADJECTIVES_DE = ["lauwarm", "warm", "kalt", "heiß", "kochend", "eiskalt", "gefiltert", "abgekocht"];

/** English words that only describe a water ("hot or cold water", "ice water"); every other English word beside a water is a name. */
export const WATER_ADJECTIVES_EN = [
  ...["hot", "cold", "boiling", "lukewarm", "warm", "filtered", "tap", "ice", "iced", "cool", "room-temperature"],
];

/** Words that may stand with a basic ("schwarzer Pfeffer", "lauwarmes Wasser", "tap water", "ice water"). */
export const BASIC_WITH = [
  ...["schwarz", "weiß", "frisch", "gemahlen", "grob", "fein", "extra", "vergine", "nativ"],
  ...["black", "white", "ground", "freshly", "fresh", "coarse", "fine", "virgin"],
  ...WATER_ADJECTIVES_DE,
  ...WATER_ADJECTIVES_EN,
];

/** Words that appear in almost every step and do not mean an ingredient. */
export const STEP_STOP_WORDS = new Set([
  ...STATE_WORDS.map(normalize),
  "oder",
  "und",
  "or",
  "and",
  "teig",
  "teigs",
  "masse",
  "schussel",
  "ofen",
  "blech",
  "deckel",
  "alles",
  "minuten",
  "stunden",
  "ganz",
  "zimmertemperatur",
  "kugel",
  "seiten",
  "mitte",
  "brot",
  "brotchen",
  "form",
  "topf",
  "pfanne",
  "hitze",
  "grad",
  // English: kitchen words and adjectives that also describe ingredients ("brown the butter" is not brown sugar)
  "dough",
  "batter",
  "bowl",
  "oven",
  "tray",
  "sheet",
  "minutes",
  "hours",
  "about",
  "until",
  "heat",
  "brown",
  "whole",
  "ground",
  "with",
  "into",
  "over",
  "then",
  "together",
]);

/** A word before the ingredient that makes another one of it: "sour cream", "coconut milk", "saure Sahne" (cook-from-home and the product matcher). */
export const KIND_CHANGER_WORDS = [
  ...["sour", "coconut", "peanut", "almond", "oat", "soy", "rice", "sesame", "truffle", "tonic", "condensed"],
  ...["evaporated", "powdered", "icing", "cream", "cottage", "goat", "saure", "kondensierte"],
];

/** A word after the ingredient that makes a product of it: "tomato paste", "chicken stock", "chili flakes". */
export const PRODUCT_FORM_WORDS = [
  ...["paste", "stock", "broth", "sauce", "juice", "powder", "flakes", "puree", "extract", "ketchup", "soup", "syrup"],
  ...["vinegar", "jam", "mark", "saft", "pulver", "brühe", "soße"],
];

/** The first parts of a German compound that keep the ingredient: "Weizenmehl" is "Mehl", "Schlagsahne" is "Sahne" (a positive list). */
export const SORTS: [string, string[]][] = [
  ["Mehl", ["weizen"]],
  ["Tomate", ["kirsch", "cocktail", "rispen", "strauch", "fleisch", "dosen", "roma"]],
  ["Zwiebel", ["gemüse", "haushalts", "speise"]],
  ["Sahne", ["schlag", "koch"]],
  ["Milch", ["voll", "frisch"]],
  ["Käse", ["reibe"]],
  ["Hefe", ["trocken"]],
  ["Zucker", ["kristall", "raffinade"]],
  ["Kartoffel", ["speise"]],
  ["Paprika", ["spitz", "gemüse"]],
  ["Hackfleisch", ["rinder", "schweine"]],
];

/** A word without the plural and case endings `ingredientKey` cuts only off longer words ("hefe", but "trockenhef"). */
export const tail = (w: string): string => w.replace(/(?:en|e|n)$/, "");

/** The declension ending of a German word ("brauner" → "er"), or "". One rule for the key, the tails and the "oder" cut. */
export const inflectionOf = (w: string): string => /(?:er|es|en|em|e)$/iu.exec(w)?.[0].toLowerCase() ?? "";

/** The word without its declension ending ("gehackte" → "gehackt"). */
export const withoutInflection = (w: string): string => w.slice(0, w.length - inflectionOf(w).length);

/** Is the word, or the word without a declension ending, in the set? */
export const inSetOrDeclined = (set: ReadonlySet<string>, w: string): boolean =>
  set.has(w) || set.has(withoutInflection(w));

/** A set of words folded like the matcher folds them (lower case, no umlauts). */
export const foldedSet = (...list: string[]): Set<string> => new Set(list.map(normalize));

/** A word reduced to its letters and hyphens ("(gehackt)," → "gehackt"). */
export const lettersOf = (w: string): string => w.replace(/[^\p{L}-]+/gu, "");

/** Notes about an ingredient as a regular expression source: an amount ("to taste", "nach Belieben") or a purpose ("zum Anbraten", "for the frosting"). One list for captions and for the split of "X und Y" (src/splitAnd.ts). */
export const INGREDIENT_NOTE_WORDS = String.raw`to taste|nach (?:geschmack|belieben)|as needed|bei bedarf|optional|zum (?:garnieren|servieren|bestreuen|braten|anbraten|backen|kochen|frittieren|verzieren|dekorieren|einfetten|bestäuben|beträufeln|würzen|abschmecken|panieren)|zur (?:dekoration|garnitur|deko|verzierung)|for (?:the )?(?:serving|garnish|garnishing|frosting|icing|topping|dusting|decoration|frying|greasing|brushing|glaze|sauce|dressing|dough)`;
