// Heads of German compounds and the completion of an elided stem ("Schweine-" beside "Rinderhackfleisch"): one rule for the names of a
// shopping list (src/buyOr.ts) and for the titles of a retailer (src/productOr.ts). Pure; tested in tests/stemHeads.test.ts.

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

/**
 * Middle components of a compound front ("Weiß|wein|essig", "Wal|nuss|öl", "Kürbis|kern|öl") with the words that may stand before them
 * (`before`) and, among these, the bound ones (`bound`): a bound word is no product without the middle ("Rot", "Wal", "Erd", "Trauben",
 * "Pekan", "Para"), so as a stem it shares the middle with the front of the next word ("Rot-" beside "Weißweinessig" is Rotweinessig,
 * "Erd-" beside "Walnussöl" is Erdnussöl, "Pekan-" beside "Walnussöl" is Pekannussöl), never "Rotessig" or "Erdöl". Where the front of the
 * next word carries no middle ("Erd- oder Sonnenblumenöl"), a bound stem gives nothing: its plain cut would be an invented word
 * ("Erdöl"), unless the head itself starts with the stem's middle ("Rot- oder Weißwein", "Hasel- oder Walnüsse"). A free word
 * ("Sonnenblumen", "Macadamia", "Cashew") is a product of its own ("Sonnenblumenöl") and keeps the plain cut: "Sonnenblumen- oder
 * Traubenkernöl" is "Sonnenblumenöl", not "Sonnenblumenkernöl".
 */
const MIDDLES: Record<string, { before: Set<string>; bound: Set<string> }> = {
  wein: {
    before: new Set(["weiß", "weiss", "rot", "rosé", "rose"]),
    bound: new Set(["weiß", "weiss", "rot", "rosé", "rose"]),
  },
  nuss: {
    before: new Set(["hasel", "wal", "erd", "pekan", "cashew", "macadamia", "para"]),
    bound: new Set(["hasel", "wal", "erd", "pekan", "para"]),
  },
  kern: { before: new Set(["kürbis", "trauben", "sonnenblumen"]), bound: new Set(["kürbis", "trauben"]) },
};

/**
 * The stem + the whole rest of the word when the front is "X + middle" and X and the stem belong to that middle (the stem a bound one);
 * "" (no completion) when the stem is a bound one but does not fit, or the front has no middle and the head does not start with one of
 * the stem's; undefined when the stem is free or of no group, or the head brings the middle itself (the plain cut counts).
 */
function sharedMiddle(stem: string, front: string, rest: string, word: string): string | undefined {
  const lowStem = stem.toLowerCase();
  if (!Object.values(MIDDLES).some((m) => m.bound.has(lowStem))) return undefined;
  for (const [middle, { before, bound }] of Object.entries(MIDDLES)) {
    if (!front.endsWith(middle) || front.length - middle.length < MIN_STEM) continue;
    const x = front.slice(0, -middle.length);
    return before.has(x) && bound.has(lowStem) ? `${stem}${word.slice(x.length)}` : "";
  }
  const own = Object.entries(MIDDLES).filter(([, m]) => m.bound.has(lowStem));
  const forms = (middle: string): string[] => (middle === "nuss" ? [middle, "nüss"] : [middle]);
  return own.some(([middle]) => forms(middle).some((f) => rest.startsWith(f))) ? undefined : "";
}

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
  const cuts: number[] = [];
  for (let at = MIN_STEM; at < word.length; at++) {
    const front = lower.slice(0, at);
    const rest = lower.slice(at);
    const long = at > stem.length + SPREAD;
    if (long && !LONG_FRONTS.has(front)) continue;
    if (!HEADS.includes(rest)) continue;
    // A stem of a middle group ("Rot-", "Erd-") beside "Weißweinessig" / "Walnussöl": the middle is shared or nothing is completed.
    const shared = sharedMiddle(stem, front, rest, word);
    const viaMiddle = shared !== undefined && shared !== "";
    // A long front (a known single component) is a cut for the names of a shopping list, and strict only through a shared middle
    // ("Trauben- oder Kürbiskernöl"). Loose (names of a shopping list): "Rotwein|essig" is a cut too ("Balsamico- oder Rotweinessig").
    if (long && !loose && !viaMiddle) continue;
    const wine = loose && rest === "essig" && front.endsWith("wein");
    if (!wine && !viaMiddle && HEADS.some((h) => front.length > h.length && front.endsWith(h))) continue;
    if (shared !== undefined) return shared || undefined;
    cuts.push(at);
  }
  return cuts.length === 1 ? `${stem}${word.slice(cuts[0])}` : undefined;
}
