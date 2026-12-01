// Which kind of dish a recipe is (ADR 0013, #267), for the built-in illustration that stands in when no picture could be
// made or found: from the title first, then the recipe's category, then its ingredients. Words in German and English,
// matched as parts of words (German compounds: "Tomatensuppe" has "suppe"). Pure, tests in tests/dishCategory.test.ts.

export const DISH_CATEGORIES = [
  "soup",
  "pasta",
  "salad",
  "baking",
  "bread",
  "meat",
  "fish",
  "vegetables",
  "dessert",
  "breakfast",
  "default",
] as const;
export type DishCategory = (typeof DISH_CATEGORIES)[number];

/** Short words that must stand alone ("eis" is in "Reis"). */
const word = (w: string) => `(?<![\\p{L}])${w}(?![\\p{L}])`;

/** In the order they are tried: the first that matches wins ("Brotsuppe" is a soup, "Apfelkuchen" a bake). */
const WORDS: [Exclude<DishCategory, "default">, RegExp][] = [
  [
    "dessert",
    new RegExp(
      `dessert|nachtisch|pudding|mousse|tiramisu|panna cotta|parfait|eiscreme|ice cream|${word("eis")}|${word("sorbet")}|schokolade|chocolate|kompott|crumble|cheesecake|k[äa]sekuchen|brownie|waffel|pfannkuchen|pancake|crêpe|crepe|kaiserschmarrn`,
      "iu",
    ),
  ],
  [
    "soup",
    new RegExp(`suppe|soup|eintopf|stew|br[üu]he|broth|chowder|gulasch|${word("brei")}|bisque|ramen|minestrone`, "iu"),
  ],
  ["salad", new RegExp(`salat|salad|bowl|coleslaw|rohkost|carpaccio`, "iu")],
  [
    "pasta",
    new RegExp(
      `pasta|nudel|spaghetti|penne|tagliatelle|lasagne|makkaroni|macaroni|fusilli|gnocchi|ravioli|tortellini|noodle|sp[äa]tzle|carbonara|bolognese|risotto|reis|rice`,
      "iu",
    ),
  ],
  [
    "bread",
    new RegExp(
      `brot|bread|br[öo]tchen|baguette|ciabatta|focaccia|zopf|br[eé]zel|pretzel|pizza|fladen|naan|sauerteig|sourdough|toast`,
      "iu",
    ),
  ],
  [
    "baking",
    new RegExp(
      `kuchen|cake|torte|muffin|cookie|keks|pl[äa]tzchen|geb[äa]ck|tarte|quiche|strudel|blech|scone|hefe|teig|dough|pie\\b|auflauf|gratin|bake|gebacken|baked`,
      "iu",
    ),
  ],
  [
    "fish",
    new RegExp(
      `fisch|fish|lachs|salmon|forelle|trout|thunfisch|tuna|kabeljau|${word("cod")}|garnele|shrimp|prawn|scampi|hering|seelachs|dorade|zander|meeresfr|seafood|sushi|muschel|mussel`,
      "iu",
    ),
  ],
  [
    "breakfast",
    new RegExp(
      `fr[üu]hst[üu]ck|breakfast|m[üu]sli|muesli|granola|porridge|haferflocken|overnight|omelett|omelet|r[üu]hrei|spiegelei|scrambled|eggs?\\b|shakshuka|toast|brunch|smoothie`,
      "iu",
    ),
  ],
  [
    "meat",
    new RegExp(
      `fleisch|meat|steak|schnitzel|braten|roast|h[äa]hnchen|chicken|h[üu]hn|pute|turkey|rind|beef|schwein|pork|lamm|lamb|hack|bulette|frikadelle|burger|wurst|sausage|speck|bacon|schinken|ham\\b|gulasch|${word("ente")}|duck|ribs|rippchen|kotelett`,
      "iu",
    ),
  ],
  [
    "vegetables",
    new RegExp(
      `gem[üu]se|vegetable|veggie|kartoffel|potato|karotte|m[öo]hre|carrot|brokkoli|broccoli|blumenkohl|cauliflower|kohl|cabbage|spinat|spinach|zucchini|aubergine|k[üu]rbis|pumpkin|paprika|pilz|mushroom|linsen|lentil|kichererbse|chickpea|bohnen|beans|tofu|falafel|ofengem`,
      "iu",
    ),
  ],
];

/** The kind of a dish; "default" when nothing says (the illustration then shows a plate with cutlery). */
export function dishCategory(r: { title: string; category?: string; ingredients?: readonly string[] }): DishCategory {
  const tiers = [r.title, r.category ?? "", (r.ingredients ?? []).slice(0, 12).join(" ")];
  for (const text of tiers) {
    if (!text.trim()) continue;
    const hit = WORDS.find(([, re]) => re.test(text));
    if (hit) return hit[0];
  }
  return "default";
}
