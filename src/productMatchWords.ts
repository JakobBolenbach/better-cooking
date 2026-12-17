// Word lists of the product matcher (issue #238, ADR 0012, src/productMatch.ts): which words of a retailer's product title say nothing
// (sizes, marketing), which make another product than the plain ingredient (processed forms), and which kinds are kept apart. All
// entries are written as normal text and folded when the matcher starts (see `wordSet` there). The words of cook-from-home that mean the
// same (kind changers, product forms) are shared from src/ingredientWords.ts. Pure data, no Obsidian.

import { KIND_CHANGER_WORDS, PRODUCT_FORM_WORDS } from "./ingredientWords";

/** Units and pack words of a size phrase ("2 kg Netz", "6 x 1,5 l", "10er"); the numbers are dropped by their digit. */
export const SIZE_WORDS = [
  ...["kg", "g", "mg", "l", "ml", "cl", "dl", "x", "er", "je", "pro", "ca", "ab", "stück", "stk", "st", "pcs"],
  ...["pck", "pkg", "packung", "beutel", "netz", "dose", "dosen", "glas", "flasche", "becher", "schale"],
  ...["tray", "schlauch", "kiste", "bund", "kg-netz"],
];

/** Marketing and filler words of a title that never decide what the product is. */
export const MARKETING_WORDS = [
  ...[
    "xxl",
    "xl",
    "aktion",
    "aktionsware",
    "sorten",
    "sorte",
    "verschiedene",
    "versch",
    "bio",
    "frisch",
    "frische",
    "frischer",
    "frisches",
    "frischen",
  ],
  ...["regional", "neu", "angebot", "fett", "type", "typ", "klasse", "kl", "handelsklasse", "sparpack", "familienpack"],
  ...["vorteilspack", "vorratspack", "und", "mit", "in", "aus", "vom", "von", "oder", "original", "organic", "fresh"],
];

/**
 * Words before the head that name no other product, dropped like marketing words: private labels (a title often comes without a brand
 * field, and their products are the cheapest) and adjectives that only describe the same product ("Fettarme Milch", "Gemischtes Hack").
 */
export const NEUTRAL_WORDS = [
  ...[
    "ja",
    "gut",
    "günstig",
    "milsani",
    "mibell",
    "kclassic",
    "k-classic",
    "beste",
    "wahl",
    "edeka",
    "rewe",
    "lidl",
    "aldi",
  ],
  ...["fettarm", "fettarme", "fettarmer", "fettarmen", "gemischt", "gemischte", "gemischtes", "gemischter", "haltbar"],
  ...["haltbare", "haltbarer", "haltbaren", "mager", "magere", "naturrein"],
  // "ersatzweise normale Walnusskerne": "normal" says nothing about the product.
  ...["normal", "normale", "normaler", "normales", "normalen", "gewöhnlich", "gewöhnliche", "gewöhnlicher"],
];

/**
 * Taste and state adjectives of a list name ("Äpfel säuerlich"): a shelf does not say them, so they are dropped on both sides like neutral words
 * and never block a product. Only for fresh produce (the aisle of the item or title): "fruchtiger Essig" or "aromatischer Reis" keep the word. Any ending of the adjective counts (the matcher keys the word). Adjectives that tell products apart ("mild",
 * "scharf", "reifer Käse", "zarte Haferflocken") are kind words or stay words of the item, they are not listed.
 */
export const TASTE_WORDS = ["säuerlich", "süßlich", "aromatisch", "saftig", "knackig", "fruchtig"];

/** Flavours and additions of a title ("Tomatensauce Basilikum"): they may move the title to another aisle without changing the product. */
export const FLAVOUR_WORDS = [
  ...[
    "basilikum",
    "petersilie",
    "schnittlauch",
    "dill",
    "koriander",
    "thymian",
    "rosmarin",
    "salbei",
    "minze",
    "estragon",
  ],
  ...["oregano", "majoran", "knoblauch", "chili", "pfeffer", "curry", "kräuter", "kurkuma", "zimt", "vanille"],
];

/**
 * Words that make another product of the ingredient ("Tomaten Mark", "Zwiebel Suppe", "Kartoffel Chips", "Tomaten passiert"):
 * a product with one of them is rejected unless the item has the word itself.
 */
export const PROCESSED_WORDS = [
  ...["passiert", "gehackt", "getrocknet", "geräuchert", "eingelegt", "püriert", "paniert", "tk", "tiefgekühlt"],
  ...["gefroren", "frozen", "chips", "pulver", "saft", "mark", "brot", "suppe", "sauce", "soße", "püree", "mus"],
  ...["konfitüre", "marmelade", "aufstrich", "riegel", "kuchen", "ketchup", "paste", "drink", "brühe", "fond"],
  ...["extrakt", "essig", "sirup", "gewürz", "gewürzmischung", "dressing", "cracker", "kekse", "ringe", "powder"],
  ...["stückig", "geschält", "geschälte", "gekocht", "gegart", "brei", "flocken", "shot", "shots"],
  // A kind or state word that only the product has makes another product ("Saure Sahne", "Kondensmilch"); shared with cook-from-home.
  ...PRODUCT_FORM_WORDS,
  ...KIND_CHANGER_WORDS,
];

/**
 * Beginnings of a compound word that name another thing ("Lauchzwiebeln" are no Zwiebeln, "Süßkartoffeln" no Kartoffeln, "Puderzucker"
 * no Zucker): a compound that starts with one of them never meets the plain item (a word of the item itself is compared as equal).
 */
export const DIFFERENT_PARTS = [
  ...[
    "süßkartoffel",
    "lauch",
    "frühling",
    "puder",
    "gelier",
    "vanille",
    "grieß",
    "frucht",
    "hunde",
    "katzen",
    "wasser",
    // A spice of its own, not the one behind it ("Kreuzkümmel" is no Kümmel, "Sternanis" no Anis, "Cayennepfeffer" no Pfeffer).
    "kreuz",
    "stern",
    "cayenne",
  ],
];

/**
 * Items of three letters or fewer (Ei, Öl, Käse) take a compound only with one of these beginnings: a short word is the end of too many
 * unrelated words ("Grießbrei" ends with "ei").
 */
export const SHORT_SORTS: [string, string[]][] = [
  ["Ei", ["freiland", "boden", "land"]],
  ["Öl", ["sonnenblumen", "raps", "oliven", "pflanzen", "speise"]],
  ["Käse", ["reibe", "scheiben", "streu", "schnitt"]],
  ["Sahne", ["schlag", "koch"]],
  ["Hefe", ["frisch", "würfel"]],
];

/**
 * Beginnings of a compound that change the product but keep the head word ("Röstzwiebeln", "Backzucker", "Trockenhefe"): rejected
 * unless the item has the same beginning.
 */
export const PROCESSED_PREFIXES = ["röst", "back", "würz", "gewürz", "trocken", "räucher", "tiefkühl", "gefrier"];

/**
 * Beginnings of a compound that make a different thing of the head word ("Hafermilch" is no milk, "Erdnussbutter" no butter): rejected
 * unless the item has the same beginning. Sorts that keep the ingredient ("Weizen", "Gemüse", "Kirsch") are not listed.
 */
export const KIND_STEMS = [
  ...["hafer", "kokos", "erdnuss", "mandel", "soja", "sesam", "trüffel", "ziegen", "schaf", "cashew", "pflanz"],
  ...[
    "vegan",
    "kräuter",
    "knoblauch",
    "bärlauch",
    "trauben",
    "hagel",
    "kandis",
    "kakao",
    "schoko",
    "nuss",
    "hasel",
    "butter",
    "reis",
    "mais",
    "kichererbsen",
  ],
];

/** Kind words of an item ("rote Zwiebeln", "passierte Tomaten"): the product must have the very word, not a compound with it. */
export const KIND_WORDS = [
  ...["rot", "gelb", "grün", "weiß", "schwarz", "orange", "braun", "lila", "fest", "festkochend", "vorwiegend"],
  ...["mehlig", "mehligkochend", "passiert", "gehackt", "stückig", "hell", "dunkel", "mild", "scharf", "süß", "sauer"],
];

/** Leading ALL-CAPS words of a title that are no brand ("TK Zwiebelringe"). */
export const CAPS_KEEP = ["TK", "BIO", "XXL", "XL"];

/**
 * Parts of a word that make a product no food: a title with one of them never meets a food item (the sitemap of a discounter also lists
 * "Geschirrspülsalz", "Duschgel Zitrone"; "Salz" and "Zitrone" would reach them). An item that has the part itself is exempt (a hand-written
 * "Spülmittel"). Folded like `normalize`: no umlauts, "ue" for "ü".
 */
export const NON_FOOD_PARTS = [
  ...["geschirrspül", "spülmittel", "spülmaschine", "duschgel", "duschbad", "shampoo", "waschmittel", "weichspül"],
  ...["reiniger", "entkalker", "seife", "deodorant", "zahnpasta", "zahncreme", "zahnbürste", "mundspül", "haarspray"],
  ...["haarfarbe", "rasier", "windel", "feuchttuch", "katzenfutter", "hundefutter", "tierfutter", "katzenstreu"],
  ...["toilettenpapier", "taschentuch", "putzmittel", "lufterfrischer", "raumduft", "waschpulver"],
];

/** Compounds that start with a processed beginning and are the plain thing ("Gewürznelken" are cloves, "Gewürzsalz" is no salt). */
export const PLAIN_COMPOUNDS = ["gewürznelke"];

/**
 * A mill is a kitchen tool unless it is filled: the title of an empty one has no weight ("elektrische Salz Pfeffermühle"), "Pfeffer
 * schwarz Mühle 50 g" and a brand like "Rügenwalder Mühle" are food. Only these compounds count, and only without an amount.
 */
export const EMPTY_MILLS = ["pfeffermühle", "salzmühle", "gewürzmühle", "gewuerzmuehle"];

/** Sorts of an item that only the matcher knows (cook-from-home keeps its own `SORTS`): "Milchreis" is no "Reis", "Basmatireis" is. */
export const MATCH_SORTS: [string, string[]][] = [
  [
    "Reis",
    [
      "basmati",
      "jasmin",
      "langkorn",
      "rundkorn",
      "natur",
      "vollkorn",
      "parboiled",
      "risotto",
      "duft",
      "sushi",
      "arborio",
      "carnaroli",
      "thai",
    ],
  ],
  // "Rosenpaprika" is the ground spice; its aisle word (spices) keeps it from the fresh "Paprika".
  ["Paprika", ["rosen"]],
];
