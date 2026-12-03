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
 * (`before`), among these the bound ones (`bound`), and the heads that need the middle (`needs`). A bound word is no product with
 * these heads without the middle ("Rotessig", "Erdöl", "Walöl", "Traubenöl", "Pekanöl"), so as a stem it shares the middle with the front of the next
 * word ("Rot-" beside "Weißweinessig" is Rotweinessig, "Erd-" beside "Walnussöl" is Erdnussöl, "Pekan-" beside "Walnussöl" is
 * Pekannussöl). Where the front of the next word carries no middle ("Erd- oder Sonnenblumenöl") and the head is one that needs it (`needs`;
 * for the nuts the list is turned round: only the heads in `real` are words without the middle, every other head needs it, so "Erd- oder
 * Sesampaste" never gives "Erdpaste"), the bound stem gives nothing instead of an invented word; with any other head the plain cut stays ("Rot- oder Weißkohl" is Rotkohl,
 * "Trauben- oder Apfelsaft" is Traubensaft, "Rot- oder Weißwein" is Rotwein; "Rot- oder Weißbrot" gives Rotbrot, which only a list of
 * word pairs could tell from them). A free word ("Sonnenblumen", "Macadamia", "Cashew") is a product of its own ("Sonnenblumenöl") and
 * keeps the plain cut: "Sonnenblumen- oder Traubenkernöl" is "Sonnenblumenöl", not "Sonnenblumenkernöl".
 */
const MIDDLES: Record<string, { before: Set<string>; bound: Set<string>; needs?: Set<string>; real?: Set<string> }> = {
  wein: {
    before: new Set(["weiß", "weiss", "rot", "rosé", "rose"]),
    bound: new Set(["weiß", "weiss", "rot", "rosé", "rose"]),
    needs: new Set(["essig", "öl"]),
  },
  nuss: {
    before: new Set(["hasel", "wal", "erd", "pekan", "cashew", "macadamia", "para"]),
    bound: new Set(["hasel", "wal", "erd", "pekan", "para"]),
    // Turned round: beside a bound nut stem only "nüsse" is a word without the middle ("Haselnüsse"), any other head invents one.
    real: new Set(["nüsse"]),
  },
  kern: {
    before: new Set(["kürbis", "trauben", "sonnenblumen"]),
    bound: new Set(["kürbis", "trauben"]),
    needs: new Set(["öl", "mehl"]),
  },
};

/**
 * The stem + the whole rest of the word when the front is "X + middle" and X and the stem belong to that middle (the stem a bound one);
 * "" (no completion) when the stem is a bound one but does not fit, or the front has no middle and the head is one that needs it;
 * undefined when the stem is free or of no group, or the front has no middle and the head does not need one (the plain cut counts).
 */
function sharedMiddle(stem: string, front: string, rest: string, word: string): string | undefined {
  const lowStem = stem.toLowerCase();
  const own = Object.values(MIDDLES).filter((m) => m.bound.has(lowStem));
  if (own.length === 0) return undefined;
  for (const [middle, { before, bound }] of Object.entries(MIDDLES)) {
    if (!front.endsWith(middle) || front.length - middle.length < MIN_STEM) continue;
    const x = front.slice(0, -middle.length);
    return before.has(x) && bound.has(lowStem) ? `${stem}${word.slice(x.length)}` : "";
  }
  return own.some((m) => (m.real ? !m.real.has(rest) : m.needs?.has(rest))) ? "" : undefined;
}

/** An elided stem ("Zimt-") has at least this many letters; shared with src/stepFilter.ts. */
export const MIN_STEM = 3;
/** The first component of the next word that the stem replaces is not longer than the stem by more than this many letters. */
const SPREAD = 2;

/**
 * The stem completed with the head of `word` ("Schweine" + "Rinderhackfleisch" gives "Schweinehackfleisch"), or undefined when that is not
 * certain. The head must be a known one and start where the first component of the word ends, which is not much longer than the stem ("Weizen-" beside
 * "Dinkelvollkornmehl" has no such cut and gets nothing, never "Weizenmehl"). A cut whose front part ends in a known head itself
 * ("Rinderhack|fleisch", "Putenbrust|filet") is no cut. Strict also takes a long front (a known single component) when a bound stem shares its middle
 * ("Trauben- oder Kürbiskernöl"); a bound stem beside a front without a middle gives nothing for a head that needs the middle ("Erd- oder Sonnenblumenöl"),
 * and keeps the plain cut for any other ("Rot- oder Weißkohl", "Rot- oder Weißwein"). `loose` is for the names of a shopping list, where the first choice must stay ("Oliven- oder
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
    // A stem of a middle group ("Rot-", "Erd-") beside "Weißweinessig" / "Walnussöl": the middle is shared, refused for a head that needs it, or the plain cut.
    const shared = sharedMiddle(stem, front, rest, word);
    const viaMiddle = shared !== undefined && shared !== "";
    // A long front (a known single component) is a cut for the names of a shopping list, and strict only through a shared middle
    // ("Trauben- oder Kürbiskernöl"). Loose (names of a shopping list): "Rotwein|essig" is a cut too ("Balsamico- oder Rotweinessig").
    if (long && !loose && !viaMiddle) continue;
    const wine = loose && rest === "essig" && front.endsWith("wein");
    // A front ending in a head is no cut, the front-ends-in-a-head check comes before the return, so a stem is never refused ("") at a position that is no cut anyway.
    if (!wine && !viaMiddle && HEADS.some((h) => front.length > h.length && front.endsWith(h))) continue;
    if (shared !== undefined) return shared || undefined;
    cuts.push(at);
  }
  return cuts.length === 1 ? `${stem}${word.slice(cuts[0])}` : undefined;
}
