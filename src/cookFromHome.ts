// "What can I cook with what I have at home?" (#198): the user types what is there right now, and the own recipes are
// ranked by how much of them is covered, with what is missing. No pantry to keep, no AI, nothing leaves the device.
// Ingredients are compared by their key (src/ingredientKey.ts, the one of the shopping list): a word typed matches a
// word of the recipe's line, or the end of a compound ("Mehl" covers "Weizenmehl", "Dinkelmehl" does not). Salt, pepper,
// water and cooking oil count as there; an optional line is never missing; a line with alternatives ("frische Hefe oder
// Trockenhefe") is there when one of them is. Pure, tests in tests/cookFromHome.test.ts.
import { isEquipment } from "./cooking";
import { ingredientKey } from "./ingredientKey";
import { itemFromLine } from "./shopping";
import type { IngredientGroup } from "./types";

/** Words a key may carry that say nothing about the ingredient ("Salz und Pfeffer"). */
const FILLER = new Set(["und", "and", "oder", "or", "etwas", "some", "frisch", "fresh", "gemahlen", "ground"]);

/** Ingredients everybody has: salt, pepper, water and cooking oil (keys as `ingredientKey` makes them). Special oils are not. */
const BASIC = new Set([
  "salz",
  "pfeffer",
  "wasser",
  "ol",
  "olivenol",
  "rapsol",
  "sonnenblumenol",
  "pflanzenol",
  "speiseol",
  "salt",
  "pepper",
  "water",
  "oil",
]);

/** A line that is not needed to cook the recipe. */
const OPTIONAL = /\b(optional|nach belieben|nach geschmack|to taste|if desired|falls vorhanden)\b/i;

/** The alternatives of a line: "frische Hefe oder 0,8 g Trockenhefe" is two. */
const alternatives = (line: string): string[] => line.split(/\s(?:oder|or)\s/i);

/** The name of an ingredient without amount and without what follows a comma or a bracket ("Mehl Type 00, bis 15 % Eiweiß"). */
const nameOf = (part: string): string =>
  itemFromLine(part, "")
    .name.split(/,\s|\s\(/)[0]
    .trim();

/** Words of an ingredient's key without filler: what is compared. */
const wordsOf = (part: string): string[] =>
  ingredientKey(nameOf(part))
    .split(" ")
    .filter((w) => w && !FILLER.has(w));

/** How a missing line is named: its alternatives' names, each once ("frische Hefe / Trockenhefe"). */
const shownName = (line: string): string => [...new Set(alternatives(line).map(nameOf).filter(Boolean))].join(" / ");

/**
 * Is the line one of the basics: an alternative of at most three words with a basic among them ("lauwarmes Wasser",
 * "Salz und Pfeffer", "Olivenöl extra vergine", "Wasser, nach Bedarf")?
 */
export function isBasic(line: string): boolean {
  return alternatives(line).some((part) => {
    const words = wordsOf(part);
    return words.length > 0 && words.length <= 3 && words.some((w) => BASIC.has(w));
  });
}

/** What the user typed, as the words of each ingredient: split at commas, semicolons, new lines, "und", "and", "+" and "/". */
export function haveFrom(input: string): string[][] {
  return input
    .split(/[,;\n/+]|\s(?:und|and)\s/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .map(wordsOf)
    .filter((w) => w.length > 0);
}

/**
 * The word without a last ending: `ingredientKey` cuts endings only off longer words ("hefe", but "trockenhef"; "sahn",
 * but "schlagsah"), so the end of a compound is compared without them on both sides.
 */
const stem = (w: string) => w.replace(/(?:en|e|n|s)$/, "");

/** Is `h` the word `l`, or the end of the compound `l` (three letters at least)? */
const sameOrEnd = (h: string, l: string): boolean => {
  if (l === h) return true;
  const a = stem(h);
  return a.length >= 3 && l.length > a.length && (l.endsWith(a) || stem(l).endsWith(a));
};

/** Does one thing at home cover the line: every word typed is a word of the line, or the end of one of its compounds? */
const covers = (have: string[], line: string[]): boolean => have.every((h) => line.some((l) => sameOrEnd(h, l)));

export interface CookMatch {
  path: string;
  title: string;
  /** Lines of the recipe that are needed (not basic, not optional) and how many of them are at home. */
  need: number;
  have: number;
  /** Names of the needed lines that are missing, as the shopping list writes them, each once. */
  missing: string[];
  /** Keys "group-line" of the lines not to buy (at home, basic or optional): `skip` of the shopping list. */
  skip: string[];
}

export interface CookRecipe {
  path: string;
  title: string;
  ingredients: IngredientGroup[];
  importState?: string;
}

/** A needed line of a recipe, worked out once: its key, the words of its alternatives, and its name when missing. */
interface NeededLine {
  key: string;
  parts: string[][];
  name: string;
}

/** A recipe prepared for matching: the keys work out once per list of recipes, not at every key typed. */
export interface PreparedRecipe {
  path: string;
  title: string;
  needed: NeededLine[];
  /** Keys of the lines that are never bought here: basics and optional lines. */
  free: string[];
}

/** The recipes prepared for `cookFromHome`; failure notes are left out. */
export function prepareRecipes(recipes: readonly CookRecipe[]): PreparedRecipe[] {
  return recipes
    .filter((r) => r.importState !== "fehler")
    .map((r) => {
      const needed: NeededLine[] = [];
      const free: string[] = [];
      r.ingredients.forEach((g, gi) => {
        if (isEquipment(g.title)) return;
        g.ingredients.forEach((line, zi) => {
          const key = `${gi}-${zi}`;
          if (OPTIONAL.test(line) || isBasic(line)) free.push(key);
          else needed.push({ key, parts: alternatives(line).map(wordsOf), name: shownName(line) });
        });
      });
      return { path: r.path, title: r.title, needed, free };
    });
}

/** One recipe against what is at home; undefined when nothing typed is in it or it needs nothing but basics. */
export function matchRecipe(r: PreparedRecipe, have: readonly string[][]): CookMatch | undefined {
  const missing: string[] = [];
  const skip = [...r.free];
  let got = 0;
  for (const line of r.needed) {
    if (have.some((h) => line.parts.some((words) => covers(h, words)))) {
      got++;
      skip.push(line.key);
    } else if (line.name && !missing.includes(line.name)) missing.push(line.name);
  }
  return got > 0 ? { path: r.path, title: r.title, need: r.needed.length, have: got, missing, skip } : undefined;
}

/**
 * The recipes that use something at home: the largest share of the recipe at home first (a small recipe that uses one
 * thing does not beat a large one that uses three), then the one missing least, then by title.
 */
export function cookFromHome(recipes: readonly PreparedRecipe[], input: string, limit = 30): CookMatch[] {
  const have = haveFrom(input);
  if (!have.length) return [];
  return recipes
    .map((r) => matchRecipe(r, have))
    .filter((m): m is CookMatch => !!m)
    .sort(
      (a, b) =>
        b.have / b.need - a.have / a.need ||
        a.missing.length - b.missing.length ||
        a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
    )
    .slice(0, limit);
}
