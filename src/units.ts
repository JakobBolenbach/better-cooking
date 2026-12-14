// Units of ingredient quantities: the list the parser knows, their plural forms and the metric base units.
// One place for all unit tables; src/quantities.ts and src/shopping.ts derive from them. Pure, no Obsidian.
import { ownValue } from "./ownKeys";

/** Units after which a number counts as a quantity. Order: long forms first. */
export const UNITS = [
  "Kilogramm",
  "Gramm",
  "Milligramm",
  "Milliliter",
  "Zentiliter",
  "Deziliter",
  "Liter",
  "Teelöffel",
  "Esslöffel",
  "Prisen",
  "Prise",
  "Messerspitzen",
  "Messerspitze",
  "Päckchen",
  "Packungen",
  "Packung",
  "Stücke",
  "Stück",
  "Bund",
  "Zehen",
  "Zehe",
  "Dosen",
  "Dose",
  "Becher",
  "Tassen",
  "Tasse",
  "Scheiben",
  "Scheibe",
  "Blätter",
  "Blatt",
  "Zweige",
  "Zweig",
  "Stangen",
  "Stange",
  "Stiele",
  "Stiel",
  "Stängel",
  "Töpfe",
  "Topf",
  "Handvoll",
  "Gläser",
  "Glas",
  "Würfel",
  "Tropfen",
  // English (long forms first, then abbreviations)
  "tablespoons",
  "tablespoon",
  "teaspoons",
  "teaspoon",
  "cups",
  "cup",
  "ounces",
  "ounce",
  "pounds",
  "pound",
  "pints",
  "pint",
  "quarts",
  "quart",
  "kilograms",
  "kilogram",
  "milligrams",
  "milligram",
  "grams",
  "gram",
  "milliliters",
  "milliliter",
  "millilitres",
  "millilitre",
  "liters",
  "liter",
  "litres",
  "litre",
  "pinches",
  "pinch",
  "cloves",
  "clove",
  "cans",
  "can",
  "slices",
  "slice",
  "sticks",
  "stick",
  "bunches",
  "bunch",
  "sprigs",
  "sprig",
  "stems",
  "stem",
  "stalks",
  "stalk",
  "packages",
  "package",
  "pieces",
  "piece",
  "handfuls",
  "handful",
  "tbsp",
  "Tbsp",
  "tsp",
  "lbs",
  "lb",
  "fl oz",
  "oz",
  "kg",
  "mg",
  "ml",
  "cl",
  "dl",
  "g",
  "l",
  "L",
  "TL",
  "EL",
  "Tl",
  "El",
  "gr.",
  "Gr.",
  "gr",
  "Gr",
  "Msp",
  "Pck",
  "Pkg",
  "Stk",
  "cm",
];
/**
 * Units that change with the amount, singular → plural (every form is also in UNITS). Units that stay the same
 * ("Bund", "Becher", "Päckchen", "Handvoll", "g", "EL", FIXED_PAIRS) are not listed.
 */
export const UNIT_FORMS: Record<string, string> = {
  Prise: "Prisen",
  Messerspitze: "Messerspitzen",
  Packung: "Packungen",
  Zehe: "Zehen",
  Dose: "Dosen",
  Tasse: "Tassen",
  Scheibe: "Scheiben",
  Zweig: "Zweige",
  Stange: "Stangen",
  Stiel: "Stiele",
  Topf: "Töpfe",
  tablespoon: "tablespoons",
  teaspoon: "teaspoons",
  cup: "cups",
  ounce: "ounces",
  pound: "pounds",
  pint: "pints",
  quart: "quarts",
  kilogram: "kilograms",
  milligram: "milligrams",
  gram: "grams",
  milliliter: "milliliters",
  millilitre: "millilitres",
  liter: "liters",
  litre: "litres",
  pinch: "pinches",
  clove: "cloves",
  can: "cans",
  slice: "slices",
  stick: "sticks",
  bunch: "bunches",
  sprig: "sprigs",
  stem: "stems",
  stalk: "stalks",
  package: "packages",
  piece: "pieces",
  handful: "handfuls",
};

/** Abbreviations of units that are not in `UNITS` ("3 Stck.", "2 pcs"). */
export const EXTRA_UNITS = ["stck", "pcs"];
/** Real abbreviations of units, written with a period ("2 EL.", "3 Stk."); no nouns ("Dose", "Glas", "can", "cup"). */
export const UNIT_ABBREVIATIONS = [
  "kg",
  "mg",
  "ml",
  "cl",
  "dl",
  "el",
  "tl",
  "stk",
  "pck",
  "pkg",
  "tbsp",
  "tsp",
  "oz",
  "lb",
  "lbs",
];

/** Written in two forms, but after a number always the singular, like "Stück": "6 Blatt Gelatine", "2 Glas". */
export const FIXED_PAIRS: [string, string][] = [
  ["Stück", "Stücke"],
  ["Blatt", "Blätter"],
  ["Glas", "Gläser"],
];
const UNIT_SINGULAR: Record<string, string> = Object.fromEntries(
  [...Object.entries(UNIT_FORMS), ...FIXED_PAIRS].map(([one, many]) => [many, one]),
);

/** Singular of a unit written in either form ("Prisen" → "Prise"); other units stay as they are. */
export const singularUnit = (unit: string): string => ownValue(UNIT_SINGULAR, unit) ?? unit;

/** The unit in the form for the amount: more than 1 → plural ("2 Prisen"), 1 and less → singular ("1 Prise"). */
export function unitFor(unit: string, amount: number): string {
  const one = singularUnit(CANONICAL.get(unit.toLowerCase()) ?? unit);
  const many = ownValue(UNIT_FORMS, one);
  if (!many) return one;
  return amount > 1 + 1e-9 ? many : one;
}

/** Weight and volume units (lower case) with their base unit (g, ml) and the factor to it; used for rounding and the shopping list. */
export const METRIC_BASE: Record<string, [string, number]> = {
  mg: ["g", 0.001],
  milligramm: ["g", 0.001],
  milligram: ["g", 0.001],
  milligrams: ["g", 0.001],
  g: ["g", 1],
  gr: ["g", 1],
  "gr.": ["g", 1],
  gramm: ["g", 1],
  gram: ["g", 1],
  grams: ["g", 1],
  kg: ["g", 1000],
  kilogramm: ["g", 1000],
  kilogram: ["g", 1000],
  kilograms: ["g", 1000],
  ml: ["ml", 1],
  milliliter: ["ml", 1],
  milliliters: ["ml", 1],
  millilitre: ["ml", 1],
  millilitres: ["ml", 1],
  cl: ["ml", 10],
  zentiliter: ["ml", 10],
  dl: ["ml", 100],
  deziliter: ["ml", 100],
  l: ["ml", 1000],
  liter: ["ml", 1000],
  liters: ["ml", 1000],
  litre: ["ml", 1000],
  litres: ["ml", 1000],
};

/**
 * Units of things that are counted: scaled amounts are whole or half ("3 ½ Stück", not "3 ⅓ Stück"), like amounts
 * without a unit. Measures (spoons, cups, weights) are not listed; they keep thirds and quarters.
 */
const COUNTABLE = new Set(
  [
    ...["Stück", "Stücke", "Stk", "Zehe", "Zehen", "Dose", "Dosen", "Scheibe", "Scheiben", "Blatt", "Blätter"],
    ...[
      "Würfel",
      "Zweig",
      "Zweige",
      "Stiel",
      "Stiele",
      "Stange",
      "Stangen",
      "Stängel",
      "Topf",
      "Töpfe",
      "Päckchen",
      "Packung",
      "Packungen",
      "Pck",
      "Pkg",
      "Bund",
      "Glas",
      "Gläser",
    ],
    ...["piece", "pieces", "clove", "cloves", "can", "cans", "slice", "slices", "stick", "sticks", "sprig", "sprigs"],
    ...["package", "packages", "bunch", "bunches", "stem", "stems", "stalk", "stalks"],
  ].map((u) => u.toLowerCase()),
);

export const isCountable = (unit: string | undefined): boolean => !unit || COUNTABLE.has(unit.toLowerCase());

/** Other units that can be added up, with their base unit and factor; weight and volume are in METRIC_BASE. */
const BASE: Record<string, [string, number]> = {
  tl: ["TL", 1],
  teelöffel: ["TL", 1],
  el: ["EL", 1],
  esslöffel: ["EL", 1],
  päckchen: ["Päckchen", 1],
  pck: ["Päckchen", 1],
  pkg: ["Päckchen", 1],
  stück: ["", 1],
  stk: ["", 1],
  piece: ["", 1],
  tsp: ["tsp", 1],
  teaspoon: ["tsp", 1],
  tbsp: ["tbsp", 1],
  tablespoon: ["tbsp", 1],
  cup: ["cup", 1],
  oz: ["oz", 1],
  ounce: ["oz", 1],
  lb: ["oz", 16],
  lbs: ["oz", 16],
  pound: ["oz", 16],
};

/** Base unit and factor of a unit (see `BASE`); amounts in the same base unit can be added up. Singular and plural ("Prise", "Prisen") are one unit. */
export const baseUnit = (unit?: string): [string, number] => {
  if (!unit) return ["", 1];
  const one = singularUnit(unit);
  return ownValue(METRIC_BASE, one.toLowerCase()) ?? ownValue(BASE, one.toLowerCase()) ?? [one, 1];
};

/** Spellings of "gram" that are no unit symbol: "250 gr Mandeln", "250 Gr. Zucker". */
export const GR_UNIT = /^gr\.?$/i;

/** Unit nouns ("Prise", "Zweig", "Msp") are read in any case; single letters and spoons ("l", "g", "EL") are not, they would flip. */
const CASE_FREE = new Set(UNITS.filter((u) => /^\p{Lu}\p{Ll}{2,}/u.test(u) && !GR_UNIT.test(u)));
// A noun that is also a unit in lower case ("milliliter", "Tbsp"/"tbsp") keeps the spelling as written.
const CANONICAL = new Map(
  [...CASE_FREE].filter((u) => !UNITS.includes(u.toLowerCase())).map((u) => [u.toLowerCase(), u]),
);

/** Regular expression source that matches the units: nouns in any case, the other ones as written. */
export const UNIT_SOURCE = UNITS.map((u) => {
  const escaped = u.replace(".", "\\.");
  if (!CASE_FREE.has(u)) return escaped;
  return [...escaped]
    .map((c) => (c.toLowerCase() === c.toUpperCase() ? c : `[${c.toUpperCase()}${c.toLowerCase()}]`))
    .join("");
}).join("|");

/** A unit in its written form of the table: "prise" → "Prise", "gr." → "g"; any other text stays as it is. */
export const canonicalUnit = (unit: string): string =>
  GR_UNIT.test(unit) ? "g" : (CANONICAL.get(unit.toLowerCase()) ?? unit);
