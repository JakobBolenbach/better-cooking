// Units a store cannot price, turned into grams or millilitres as estimates (issue #238, ADR 0012): spoons, cups, pinches, ounces and pounds,
// the density of an ingredient (g against ml), and the units of herbs and the like (a sprig, a bunch), which need at least one pack.
// Every value is a rounded kitchen figure, so everything made from them is marked "estimated" in the plan. Pure, no Obsidian.
// Tested in tests/unitConversion.test.ts.

import { ingredientKey } from "./ingredientKey";
import { singularUnit } from "./units";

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

const lookup = (unit: string): string => singularUnit(unit.trim().replace(/\.$/, "")).toLowerCase();

/** What a unit turns into: grams, millilitres, or packs (see PACK_KIND); null for a unit that is none of these (also g, ml and pieces). */
export type Converted = { unit: "g" | "ml"; factor: number } | { pack: "one" | "count" | "least" } | null;

export function convertUnit(unit: string | undefined): Converted {
  if (!unit) return null;
  const u = lookup(unit);
  if (ML[u] !== undefined) return { unit: "ml", factor: ML[u] };
  if (G[u] !== undefined) return { unit: "g", factor: G[u] };
  return PACK_KIND[u] ? { pack: PACK_KIND[u] } : null;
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

const OIL = /(?:^|[^h])ol$|^oil/;
const words = (key: string): string[] => key.split(" ").filter(Boolean);

function matches(stem: string, have: string[]): boolean {
  const parts = words(ingredientKey(stem));
  if (parts.length > 1) return parts.every((p) => have.includes(p));
  return have.some((w) => w.endsWith(parts[0]));
}

/** Grams per millilitre of the item (its ingredientKey); an oil is 0.92, an unknown ingredient 1.0. */
export function densityOf(key: string): number {
  const have = words(key);
  for (const e of DENSITY) if (e.stems.some((s) => matches(s, have))) return e.density;
  return have.some((w) => OIL.test(w)) ? 0.92 : DEFAULT_DENSITY;
}

/** Millilitres to grams and back through the density of the item. */
export const mlToGrams = (key: string, ml: number): number => ml * densityOf(key);
export const gramsToMl = (key: string, grams: number): number => grams / densityOf(key);
