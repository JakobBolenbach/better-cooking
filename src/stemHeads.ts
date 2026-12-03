// Heads of German compounds and the completion of an elided stem ("Schweine-" beside "Rinderhackfleisch"): one rule for the names of a
// shopping list (src/buyOr.ts) and for the titles of a retailer (src/productOr.ts). Pure; tested in tests/productOr.test.ts.

/** Heads of German compounds, longest first: what "Schweine-" gets from the word behind "oder" ("Rinderhack" → "hack"). */
export const HEADS = [
  ...[
    "hackfleisch",
    "stollen",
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

/**
 * Long first components a shopping list may elide in front of a shorter one ("Oliven- oder Sonnenblumenöl"): single components only, a
 * deliberate list. Any other long front may hold two components ("Kalbsbrat|wurst", "Dinkelvollkorn|mehl") and gives no cut.
 */
const LONG_FRONTS = new Set(
  "sonnenblumen,kürbiskern,traubenkern,weißwein,rotwein,weisswein,haselnuss,erdnuss,walnuss,balsamico,sesam,kokos,mandel".split(
    ",",
  ),
);

/** Colour words that open a wine compound: with them "Rot-" is no stem of "essig" ("Rotessig" does not exist), only of "wein" + the rest. */
const WINE_COLOURS = new Set(["weiß", "weiss", "rot", "rosé", "rose"]);

/** An elided stem ("Zimt-") has at least this many letters; shared with src/stepFilter.ts. */
export const MIN_STEM = 3;
/** The first component of the next word that the stem replaces is not longer than the stem by more than this many letters. */
const SPREAD = 2;

/**
 * The stem completed with the head of `word` ("Schweine" + "Rinderhackfleisch" gives "Schweinehackfleisch"), or undefined when that is not
 * certain. The head must be a known one and start where the first component of the word ends, which is not much longer than the stem ("Weizen-" beside
 * "Dinkelvollkornmehl" has no such cut and gets nothing, never "Weizenmehl"). A cut whose front part ends in a known head itself
 * ("Rinderhack|fleisch", "Putenbrust|filet") is no cut. `loose` is for the names of a shopping list, where the first choice must stay ("Oliven- oder
 * Sonnenblumenöl" gives "Olivenöl"): the front part may be longer when it is a known single component ("Sonnenblumen"), the rest of the rules hold. Two cuts or none give nothing: a missing completion is a miss, a guess a wrong price.
 */
export function completeStem(stem: string, word: string, loose = false): string | undefined {
  const lower = word.toLowerCase();
  const colour = loose && WINE_COLOURS.has(stem.toLowerCase());
  const cuts: number[] = [];
  for (let at = MIN_STEM; (loose || at <= stem.length + SPREAD) && at < word.length; at++) {
    const front = lower.slice(0, at);
    const rest = lower.slice(at);
    if (at > stem.length + SPREAD && !LONG_FRONTS.has(front)) continue;
    // Loose (names of a shopping list): any front length, and "Rotwein|essig" is a cut ("Balsamico- oder Rotweinessig" gives Balsamicoessig).
    const wine = loose && rest === "essig" && front.endsWith("wein");
    // A colour stem ("Rot-") beside "Weißweinessig": the wine is shared, "Rot" + "wein" + "essig", never "Rotessig"; no fitting colour, no cut.
    if (wine && colour) {
      const x = front.slice(0, -4);
      if (Math.abs(x.length - stem.length) <= SPREAD && WINE_COLOURS.has(x)) return `${stem}${word.slice(x.length)}`;
      return undefined;
    }
    if (HEADS.includes(rest) && (wine || !HEADS.some((h) => front.length > h.length && front.endsWith(h))))
      cuts.push(at);
  }
  return cuts.length === 1 ? `${stem}${word.slice(cuts[0])}` : undefined;
}
