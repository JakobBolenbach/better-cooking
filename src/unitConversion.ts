// Units a store cannot price, turned into grams or millilitres as estimates (issue #238, ADR 0012): spoons, cups, pinches, ounces and pounds,
// the density of an ingredient (g against ml), and the units of herbs and the like (a sprig, a bunch), which need at least one pack.
// Every value is a rounded kitchen figure, so everything made from them is marked "estimated" in the plan. Pure, no Obsidian.
// Tested in tests/unitConversion.test.ts.

import { ingredientKey } from "./ingredientKey";
import { isMassForm } from "./processedWords";
import { singularUnit } from "./units";
import { ownValue } from "./ownKeys";

/** Millilitres of one unit. A German "Tasse" is 200 ml, an English "cup" 240 ml. */
const ML: Record<string, number> = {
  el: 15,
  esslöffel: 15,
  tbsp: 15,
  tablespoon: 15,
  tl: 5,
  teelöffel: 5,
  tsp: 5,
  teaspoon: 5,
  tasse: 200,
  cup: 240,
  "fl oz": 29.57,
  floz: 29.57,
};
/** Grams of one unit. A pinch and a knife tip are half a gram. */
const G: Record<string, number> = {
  prise: 0.5,
  messerspitze: 0.5,
  msp: 0.5,
  pinch: 0.5,
  oz: 28.35,
  ounce: 28.35,
  lb: 453.6,
  lbs: 453.6,
  pound: 453.6,
};
/**
 * Units of a part of a plant or a bundle of it. A sprig, a stem or a handful are a part of a pack: the item needs at least one pack,
 * whatever its size ("one"). A bunch or a pot is a whole pack: three bunches are three packs ("count"). A sheet ("Blatt") is a count
 * with unknown pack size: it is priced exactly against a pack in sheets, otherwise one pack is the least ("least").
 */
const PACK_KIND: Record<string, "one" | "count" | "least"> = {
  ...Object.fromEntries(
    ["zweig", "stiel", "stängel", "handvoll", "sprig", "stem", "stalk", "handful"].map((u) => [u, "one"]),
  ),
  ...Object.fromEntries(["bund", "topf", "bunch"].map((u) => [u, "count"])),
  blatt: "least",
};

/** Herbs for which a price per bunch or pot may stand for a weight or volume (the size of the pack is not known): a fixed list, no other ingredient. */
const HERBS = [
  ...[
    "petersilie",
    "schnittlauch",
    "basilikum",
    "dill",
    "koriander",
    "minze",
    "thymian",
    "rosmarin",
    "salbei",
    "oregano",
  ],
  ...[
    "majoran",
    "estragon",
    "kerbel",
    "liebstöckel",
    "zitronenmelisse",
    "parsley",
    "chives",
    "basil",
    "cilantro",
    "coriander",
  ],
  ...["mint", "thyme", "rosemary", "sage", "marjoram", "tarragon", "chervil", "lovage", "lemon balm"],
];

const words = (key: string): string[] => key.split(" ").filter(Boolean);
const lookup = (unit: string): string => singularUnit(unit.trim().replace(/\.$/, "")).toLowerCase();

const PACKET_UNITS = ["päckchen", "pck", "pkg", "packet", "pack"];

/**
 * Units that are a pack or a piece of a known size for one kind of ingredient: a cube of yeast is 42 g, a packet of dry yeast 7 g, of
 * baking powder 15 g, of vanilla sugar 8 g, a stick of butter 113 g (a quarter pound), a cup (Becher) of cream 200 ml and of yoghurt
 * 150 g, a clove of garlic 5 g, a slice of bacon 20 g. The sizes are the ones printed on the usual packs and used in recipes; the plan
 * marks what it makes from them as estimated. An ingredient without an entry keeps the unit as a need of its own.
 */
const PIECE_UNITS: { units: string[]; stems: string[]; unit: "g" | "ml"; size: number }[] = [
  { units: ["würfel", "cube"], stems: ["hefe", "yeast"], unit: "g", size: 42 },
  { units: PACKET_UNITS, stems: ["hefe", "yeast"], unit: "g", size: 7 },
  { units: PACKET_UNITS, stems: ["backpulver", "baking powder"], unit: "g", size: 15 },
  {
    units: PACKET_UNITS,
    stems: ["vanillezucker", "vanillinzucker", "vanilla sugar"],
    unit: "g",
    size: 8,
  },
  { units: ["stick"], stems: ["butter"], unit: "g", size: 113 },
  { units: ["becher"], stems: ["sahne", "heavy cream", "whipping cream", "double cream"], unit: "ml", size: 200 },
  { units: ["becher"], stems: ["joghurt", "yoghurt", "yogurt"], unit: "g", size: 150 },
  { units: ["zehe", "clove"], stems: ["knoblauch", "garlic"], unit: "g", size: 5 },
  { units: ["scheibe", "slice"], stems: ["speck", "bacon"], unit: "g", size: 20 },
  { units: ["scheibe", "slice"], stems: ["käse", "cheese"], unit: "g", size: 25 },
  { units: ["scheibe", "slice"], stems: ["schinken", "ham"], unit: "g", size: 25 },
  { units: ["scheibe", "slice"], stems: ["brot", "bread"], unit: "g", size: 40 },
];

/** A packet ("Päckchen", "Pck."): for yeast the little bag of dry yeast, 7 g. */
export const isPacketUnit = (unit?: string): boolean => !!unit && PACKET_UNITS.includes(lookup(unit));

/** A packet of yeast as the line writes it ("1 Päckchen Hefe", not "frische Hefe" or "Würfel"): the dry bag, 7 g (see `freshYeastForPacket`). */
export const isYeastPacket = (unit: string | undefined, name: string): boolean =>
  isPacketUnit(unit) && /hefe|yeast/iu.test(name) && !/frisch|fresh|würfel|wurfel|cube/iu.test(name);

/** A unit of a piece or pack with a typical size ("Becher", "Würfel", "stick"): a size written on the line ("(500 g)") has priority over the table. */
export const isSizedPieceUnit = (unit?: string): boolean =>
  !!unit && PIECE_UNITS.some((e) => e.units.includes(lookup(unit)));

/** Spoons and pinches: the units of a small seasoning amount that a herb bought anyway covers (see settleHerbs in src/shopBundle.ts). Cups, ounces and the like are not. */
const SPOONS = new Set([
  ...["el", "esslöffel", "tbsp", "tablespoon", "tl", "teelöffel", "tsp", "teaspoon"],
  ...["prise", "messerspitze", "msp", "pinch"],
]);
export const isSpoonUnit = (unit?: string): boolean => !!unit && SPOONS.has(lookup(unit));

/**
 * Words that make a herb name something else than the fresh herb: dried or ground spice, seeds, and products made with a herb (pesto,
 * pickles, sauce, oil, tea, salt). ingredientKey keeps "gemahlen" and "getrocknet" in the key, so they are found here.
 */
const NOT_FRESH_WORDS = [
  ...["getrocknet", "getr", "gefroren", "tiefgekühlt", "tk", "eingelegt", "konserviert"],
  ...["dried", "dry", "frozen", "pickled", "pulver", "extrakt", "extract"],
  ...["samen", "seed", "körner", "pesto", "pickle", "gurke", "sauce", "soße", "sosse", "senf", "mustard"],
  ...["essig", "vinegar", "öl", "oil", "tee", "tea", "salz", "salt", "paste", "butter", "käse", "cheese"],
  ...["dip", "aufstrich", "spread", "wurst", "sirup", "syrup", "likör", "liqueur", "marmelade", "jam"],
];
/** The key of each word and whether the word itself has five letters or more: ingredientKey cuts a long word ("sauce" is "sauc"), so the length is taken before. */
const NOT_FRESH = NOT_FRESH_WORDS.map((w) => ({ stem: ingredientKey(w), long: w.length >= 5 }));
/** A short word must be the whole word ("tea" is not in "steak"); a long one may be a part of a compound ("Kräutersauce"). Known limit: "in Öl" is cut off before the key. */
const isNotFresh = (word: string): boolean =>
  isMassForm(word) || NOT_FRESH.some((s) => word === s.stem || (s.long && word.includes(s.stem)));

/**
 * The ingredient (its ingredientKey) is the fresh herb of the fixed list: the word itself, not a part of another word ("dillgurke"), and
 * not dried, ground, seeds or a product made with it ("gemahlener Koriander", "dill pickles", "basil pesto").
 */
export const isHerb = (key: string): boolean => {
  const have = words(key);
  return HERBS.some((h) => words(ingredientKey(h)).every((p) => have.includes(p))) && !have.some(isNotFresh);
};

/** A bunch ("Bund", "bunch"), not a pot: the unit a bunch weight of a herb applies to (src/pieceWeights.ts). */
export const isBunchUnit = (unit?: string): boolean => !!unit && ["bund", "bunch"].includes(lookup(unit));

/** What a unit turns into: grams, millilitres, or packs (see PACK_KIND); null for a unit that is none of these (also g, ml and pieces). */
export type Converted = { unit: "g" | "ml"; factor: number } | { pack: "one" | "count" | "least" } | null;

/** `key`: the ingredient (its ingredientKey); the units of PIECE_UNITS have a size only for the ingredients listed there. */
export function convertUnit(unit: string | undefined, key?: string): Converted {
  if (!unit) return null;
  const u = lookup(unit);
  // Own keys only: a unit of a note may be "constructor" (#635).
  const ml = ownValue(ML, u);
  if (ml !== undefined) return { unit: "ml", factor: ml };
  const g = ownValue(G, u);
  if (g !== undefined) return { unit: "g", factor: g };
  const have = key === undefined ? [] : words(key);
  const piece = PIECE_UNITS.find((e) => e.units.includes(u) && e.stems.some((s) => matches(s, have)));
  if (piece) return { unit: piece.unit, factor: piece.size };
  const pack = ownValue(PACK_KIND, u);
  return pack ? { pack } : null;
}

/**
 * Grams of one millilitre for the ingredients where it matters; everything else (water, milk, stock, cream and what is not in the table)
 * is 1.0. Words are matched like ingredientKey writes them: a stem at the end of a word ("Weizenmehl" is flour, "Puderzucker" is
 * powdered sugar), the more specific entry first.
 */
const DENSITY: { stems: string[]; density: number }[] = [
  { stems: ["puderzucker", "staubzucker", "powdered sugar", "icing sugar"], density: 0.56 },
  { stems: ["zucker", "sugar"], density: 0.85 },
  { stems: ["mehl", "flour"], density: 0.55 },
  { stems: ["butter"], density: 0.95 },
  { stems: ["honig", "honey"], density: 1.4 },
  { stems: ["reis", "rice"], density: 0.85 },
  {
    stems: ["wasser", "water", "milch", "milk", "brühe", "fond", "stock", "broth", "sahne", "rahm", "cream"],
    density: 1,
  },
];
export const DEFAULT_DENSITY = 1;
/** Grams per millilitre of the fresh leaves of a herb of the fixed list (isHerb), an estimate like the others. */
export const HERB_DENSITY = 0.1;

const OIL = /(?:^|[^h])ol$|^oil/;

function matches(stem: string, have: string[]): boolean {
  const parts = words(ingredientKey(stem));
  if (parts.length > 1) return parts.every((p) => have.includes(p));
  // ingredientKey cuts an ending of long words only ("trockenhef", "schlagsah" against "hefe", "sahn"): the stem may be one letter longer.
  const [head] = parts;
  return have.some((w) => w.endsWith(head) || (head.length > 3 && w.endsWith(head.slice(0, -1))));
}

/** Grams per millilitre of the item (its ingredientKey); an oil is 0.92, an unknown ingredient 1.0. */
export function densityOf(key: string): number {
  const have = words(key);
  for (const e of DENSITY) if (e.stems.some((s) => matches(s, have))) return e.density;
  // Loose fresh leaves are light: a cup of basil leaves is about 25 g, not 240 g.
  if (isHerb(key)) return HERB_DENSITY;
  return have.some((w) => OIL.test(w)) ? 0.92 : DEFAULT_DENSITY;
}

/** Millilitres to grams and back through the density of the item. */
export const mlToGrams = (key: string, ml: number): number => ml * densityOf(key);
export const gramsToMl = (key: string, grams: number): number => grams / densityOf(key);
