// "What can I cook with what I have at home?" (#198): the user types what is there right now, and the own recipes are
// ranked by how little is missing, with what is missing. No pantry to keep, no AI, nothing leaves the device.
//
// The rule is the one of the shopping list (src/ingredientKey.ts): when in doubt, two names are different, because a
// line counted as "there" is not bought. Words are compared one by one in their order, each as `ingredientKey` writes a
// single word (lower case, no umlauts, endings cut). A typed item covers a line when its last word (the ingredient) is a
// word of the line and nothing around it changes the kind: "sour cream" is no cream, "tomato paste" no tomatoes. A German
// compound is the same ingredient only when its first part is a known sort ("Weizenmehl" is "Mehl", "Kirschtomaten" are
// "Tomaten"); otherwise it is another one ("Knoblauch" is no "Lauch", "Kokosmilch" no "Milch", "Dinkelmehl" no "Mehl").
// Salt, pepper, water and cooking oil count as there, by their whole name ("sesame oil" and "bell peppers" do not). A
// line can hold several ingredients ("Butter und Salz": both needed) or alternatives ("frische Hefe oder Trockenhefe":
// one is enough); optional lines and groups are never needed. Pure, tests in tests/cookFromHome.test.ts.
import { isEquipment } from "./cooking";
import { correctTypos, haveItems, isLoose, makeVocabulary, type Vocabulary } from "./haveText";
import { ingredientKey } from "./ingredientKey";
import { FILLER_WORDS, KITCHEN_WORDS, NOISE_WORDS, PREPOSITIONS, PRODUCT_WORDS } from "./ingredientWords";
import { itemFromLine } from "./shopping";
import type { IngredientGroup } from "./types";

/** One word as `ingredientKey` writes it. */
const norm = (w: string): string => ingredientKey(w).trim();
const normSet = (words: string[]) => new Set(words.map(norm).filter(Boolean));

/** Words that say nothing about the ingredient. */
const FILLER = normSet(FILLER_WORDS);

const PREPOSITION_SET = normSet(PREPOSITIONS);

/** Words that say how an ingredient is prepared or in what state it is: never an item of their own in a loose text. */
const MODIFIERS = normSet([...KITCHEN_WORDS, ...PRODUCT_WORDS, ...NOISE_WORDS, "ground", "gemahlen"]);

/** A word before the ingredient that makes another one of it: "sour cream", "coconut milk", "saure Sahne". */
const KIND_CHANGERS = normSet([
  ...["sour", "coconut", "peanut", "almond", "oat", "soy", "rice", "sesame", "truffle", "tonic", "condensed"],
  ...["evaporated", "powdered", "icing", "cream", "cottage", "goat", "saure", "kondensierte"],
]);

/** A word after the ingredient that makes a product of it: "tomato paste", "chicken stock", "chili flakes". */
const PRODUCTS = normSet([
  ...["paste", "stock", "broth", "sauce", "juice", "powder", "flakes", "puree", "extract", "ketchup", "soup", "syrup"],
  ...["vinegar", "jam", "mark", "saft", "pulver", "brühe", "soße"],
]);

/** The first parts of a German compound that keep the ingredient: "Weizenmehl" is "Mehl", "Schlagsahne" is "Sahne". */
const SORTS: [string, string[]][] = [
  ["Mehl", ["weizen"]],
  ["Tomate", ["kirsch", "cocktail", "rispen", "strauch", "fleisch", "dosen", "roma"]],
  ["Zwiebel", ["gemüse", "haushalts", "speise"]],
  ["Sahne", ["schlag", "koch"]],
  ["Milch", ["voll", "frisch"]],
  ["Käse", ["reibe"]],
  ["Hefe", ["trocken"]],
  ["Zucker", ["kristall"]],
  ["Kartoffel", ["speise"]],
  ["Paprika", ["spitz", "gemüse"]],
  ["Hackfleisch", ["rinder", "schweine"]],
];

/** A word without the endings `ingredientKey` cuts only off longer words ("hefe", but "trockenhef"). */
const tail = (w: string) => w.replace(/(?:en|e|n)$/, "");

const SORT_HEADS = SORTS.map(([head, firsts]) => ({
  head: tail(norm(head)),
  firsts: firsts.map((f) => f.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()),
}));

/** The ingredient a word stands for: a known sort of a compound is its base ("weizenmehl" → "mehl"). */
function base(word: string): string {
  const w = tail(word);
  for (const s of SORT_HEADS) if (s.firsts.some((f) => w === f + s.head)) return s.head;
  return w;
}

const same = (a: string, b: string) => {
  const x = base(a);
  return x.length > 0 && x === base(b);
};

/** The words of an ingredient's name, in order: up to a preposition, without numbers and filler. */
function wordsOf(name: string): string[] {
  const out: string[] = [];
  for (const raw of name.split(/\s+/)) {
    const w = norm(raw);
    if (!w) continue;
    if (PREPOSITION_SET.has(w)) break;
    if (!/^\d/.test(w) && !FILLER.has(w)) out.push(w);
  }
  return out;
}

/** The name of an ingredient without amount, and without what follows a comma or a bracket ("Mehl Type 00, bis 15 %"). */
const nameOf = (text: string): string =>
  itemFromLine(text, "")
    .name.split(/,\s|\s\(/)[0]
    .trim();

/** Salt, pepper, water and cooking oil, as whole names, and the words that may stand with them. */
const BASIC_NAMES = [
  ...["Salz", "Meersalz", "Jodsalz", "Pfeffer", "Wasser", "Öl", "Olivenöl", "Rapsöl", "Sonnenblumenöl"],
  ...["Pflanzenöl", "Speiseöl", "neutrales Öl", "salt", "sea salt", "kosher salt", "pepper", "black pepper"],
  ...["white pepper", "water", "oil", "olive oil", "vegetable oil", "neutral oil", "canola oil", "sunflower oil"],
  "cooking oil",
];
const BASIC_WITH = normSet([
  ...["schwarz", "weiß", "frisch", "gemahlen", "grob", "fein", "lauwarm", "warm", "kalt", "heiß", "extra", "vergine"],
  ...["nativ", "black", "white", "ground", "freshly", "fresh", "coarse", "fine", "lukewarm", "cold", "hot", "virgin"],
]);
const basicKey = (words: string[]) =>
  words
    .filter((w) => !BASIC_WITH.has(w))
    .sort()
    .join(" ");
const BASICS = new Set(BASIC_NAMES.map((n) => basicKey(wordsOf(n))));

/** One ingredient of a line: its name as shown and its words. */
interface Ingredient {
  name: string;
  words: string[];
  basic: boolean;
}

/** One ingredient a line needs, with its alternatives ("frische Hefe oder Trockenhefe"). */
interface Part {
  alts: Ingredient[];
  basic: boolean;
}

const ingredient = (text: string): Ingredient => {
  const name = nameOf(text);
  const words = wordsOf(name);
  return { name, words, basic: words.length > 0 && BASICS.has(basicKey(words)) };
};

/** Does the text name a thing: a capital word (a German noun), or, in a line without capitals, any word? */
const namesThing = (text: string, capitals: boolean) =>
  !capitals || /(?:^|\s)\p{Lu}/u.test(text.replace(/^[\d\s.,/½¼¾-]+/, ""));

/**
 * Pieces of a line split at "und"/"and"/"&": a piece that names no thing ("rote und gelbe Paprika", "Kirschtomaten,
 * rote und gelbe") belongs to its neighbour, so only ingredients of their own are split off.
 */
function joinedPieces(text: string): string[] {
  const capitals = /\p{Lu}/u.test(text);
  const tokens = text.split(/(\s(?:und|and|&)\s)/u);
  const out: string[] = [];
  let pending = "";
  for (let k = 0; k < tokens.length; k += 2) {
    const sep = k > 0 ? tokens[k - 1] : "";
    const piece = tokens[k];
    if (namesThing(piece, capitals)) {
      out.push(pending + piece);
      pending = "";
    } else if (out.length && !pending) out[out.length - 1] += sep + piece;
    else pending += piece + (tokens[k + 1] ?? "");
  }
  if (pending) out.push(pending.replace(/\s(?:und|and|&)\s$/u, ""));
  return out;
}

/**
 * The ingredients of a line. With "oder"/"or" every item is an alternative ("Spaghetti, Penne oder Fusilli"); otherwise
 * "und", "and", "&" and a comma before a capital join ingredients that are all needed ("Butter und Salz").
 */
function partsOf(line: string): Part[] {
  const text = line.replace(/\s*\([^)]*\)/g, "");
  const groups = /\s(?:oder|or)\s/u.test(text)
    ? [text.split(/\s(?:oder|or)\s|,\s(?=\p{Lu})/u)]
    : text
        .split(/,\s(?=\p{Lu})/u)
        .flatMap(joinedPieces)
        .map((p) => [p]);
  return groups
    .map((g) => g.map(ingredient).filter((i) => i.words.length > 0))
    .filter((alts) => alts.length > 0)
    .map((alts) => ({ alts, basic: alts.some((a) => a.basic) }));
}

/** Is the line nothing but basics ("Salz und Pfeffer", "lauwarmes Wasser")? */
export function isBasic(line: string): boolean {
  const parts = partsOf(line);
  return parts.length > 0 && parts.every((p) => p.basic);
}

/** Does one of the items at home cover the ingredient `name` (the match rule of the results: when in doubt, different)? */
export function atHome(items: readonly string[], name: string): boolean {
  return atHomeFrom(items)(name);
}

/** The same check for many names against the same items: the words of the items are worked out once. */
export function atHomeFrom(items: readonly string[]): (name: string) => boolean {
  const have = wordsOfItems(items);
  return (name) => {
    const words = wordsOf(nameOf(name));
    return words.length > 0 && have.some((h) => covers(h, words));
  };
}

/** What the user typed or said, as the words of each item (free text, see src/haveText.ts). */
export function haveFrom(input: string): string[][] {
  return wordsOfItems(haveItems(input));
}

const wordsOfItems = (items: readonly string[]): string[][] =>
  items.map((part) => wordsOf(nameOf(part))).filter((w) => w.length > 0);

const KEEP = new Set([...KIND_CHANGERS, ...PRODUCTS, ...FILLER]);

/**
 * Does the item at home cover the ingredient? Its last word is a word of the ingredient, and no word that changes the
 * kind stands before it on one side only, and no word after it makes a product of it.
 */
function covers(have: readonly string[], words: readonly string[]): boolean {
  const head = have[have.length - 1];
  const before = have.length > 1 ? have[have.length - 2] : undefined;
  return words.some((w, i) => {
    if (!same(head, w)) return false;
    const prev = i > 0 ? words[i - 1] : undefined;
    const next = words[i + 1];
    if (prev && KIND_CHANGERS.has(prev) && prev !== before) return false;
    if (before && KIND_CHANGERS.has(before) && before !== prev) return false;
    return !(next && PRODUCTS.has(next));
  });
}

export interface CookMatch {
  path: string;
  title: string;
  /** Lines of the recipe that are needed (not basic, not optional) and how many of them are at home. */
  need: number;
  have: number;
  /** Names of the needed ingredients that are missing, each once. */
  missing: string[];
  /** Keys "group-line" of the lines not to buy (at home, basic or optional): `skip` of the shopping list. */
  skip: string[];
}

export interface CookRecipe {
  path: string;
  title: string;
  ingredients: IngredientGroup[];
  importState?: string;
  status?: string;
}

/** A needed line of a recipe, worked out once: its key and the ingredients it needs (basics left out). */
interface NeededLine {
  key: string;
  parts: Part[];
  /** Shown when the line has no name of its own to show. */
  raw: string;
}

/** A recipe prepared for matching: the words are worked out once per list of recipes, not at every key typed. */
export interface PreparedRecipe {
  path: string;
  title: string;
  needed: NeededLine[];
  /** Keys of the lines that are never bought here: basics and optional lines. */
  free: string[];
}

/** A line that is not needed to cook the recipe, or a group of such lines. */
const OPTIONAL = /\b(optional|nach belieben|nach geschmack|to taste|if desired|falls vorhanden)\b/i;

/** The recipes prepared for `cookFromHome`; failure notes and discarded recipes are left out. */
export function prepareRecipes(recipes: readonly CookRecipe[]): PreparedRecipe[] {
  return recipes
    .filter((r) => r.importState !== "fehler" && r.status !== "verworfen")
    .map((r) => {
      const needed: NeededLine[] = [];
      const free: string[] = [];
      r.ingredients.forEach((g, gi) => {
        if (isEquipment(g.title)) return;
        const optionalGroup = OPTIONAL.test(g.title ?? "");
        g.ingredients.forEach((line, zi) => {
          const key = `${gi}-${zi}`;
          const all = partsOf(line);
          const basic = all.length > 0 && all.every((p) => p.basic);
          if (optionalGroup || OPTIONAL.test(line) || basic) free.push(key);
          else needed.push({ key, parts: all.filter((p) => !p.basic), raw: line.trim() });
        });
      });
      return { path: r.path, title: r.title, needed, free };
    });
}

const coveredBy = (have: readonly string[][], part: Part) =>
  part.alts.some((a) => have.some((h) => covers(h, a.words)));

/** One recipe against what is at home; undefined when no line of it is there. */
export function matchRecipe(r: PreparedRecipe, have: readonly string[][]): CookMatch | undefined {
  const missing: string[] = [];
  // The same ingredient in two lines ("Ei", "Eier") is named once.
  const seen = new Set<string>();
  const skip = [...r.free];
  let got = 0;
  for (const line of r.needed) {
    const open = line.parts.filter((p) => !coveredBy(have, p));
    if (line.parts.length > 0 && open.length === 0) {
      got++;
      skip.push(line.key);
      continue;
    }
    const names = open.map((p) => ({
      name: [...new Set(p.alts.map((a) => a.name))].join(" / "),
      key: p.alts.map((a) => a.words.map(base).join(" ")).join("|"),
    }));
    for (const n of names.length ? names : [{ name: line.raw, key: line.raw }])
      if (n.name && !seen.has(n.key)) {
        seen.add(n.key);
        missing.push(n.name);
      }
  }
  return got > 0 ? { path: r.path, title: r.title, need: r.needed.length, have: got, missing, skip } : undefined;
}

/**
 * A text without any separator ("tomaten zwiebeln eier", `loose`) is also taken word by word, except a name that holds a
 * kind changer or a product word ("sour cream", "peanut butter", "cream cheese", "chicken stock") or is a basic ("extra
 * virgin olive oil"): such a name is one ingredient and never split.
 */
function withSingleWords(have: string[][], loose: boolean): string[][] {
  if (!loose) return have;
  const whole = (h: string[]) => h.some((w) => KIND_CHANGERS.has(w) || PRODUCTS.has(w)) || BASICS.has(basicKey(h));
  // A word of state or preparation in front of the head ("ground", "fresh", "chopped") is no ingredient of its own.
  const single = (h: string[]) => h.filter((w, i) => i === h.length - 1 || !MODIFIERS.has(w)).map((w) => [w]);
  return [...have, ...have.flatMap((h) => (h.length < 2 || whole(h) ? [] : single(h)))];
}

/** The words of the ingredients of the recipes, prepared for typos (cached per list of recipes). */
const VOCABULARY = new WeakMap<readonly PreparedRecipe[], Vocabulary>();
function vocabulary(recipes: readonly PreparedRecipe[]): Vocabulary {
  let v = VOCABULARY.get(recipes);
  if (!v) {
    const words = recipes.flatMap((r) =>
      r.needed.flatMap((l) => l.parts.flatMap((p) => p.alts.flatMap((a) => a.words))),
    );
    v = makeVocabulary(new Set(words));
    VOCABULARY.set(recipes, v);
  }
  return v;
}

/**
 * The recipes that use something at home: the ones missing least first (what can be cooked now comes first), then the
 * ones using most of what is there, then by title. All of them; the page shows the first ones.
 */
export function cookFromHome(recipes: readonly PreparedRecipe[], input: string): CookMatch[] {
  const items = haveItems(input);
  return cookWithItems(recipes, items, isLoose(input, items));
}

/** `cookFromHome` for items already read (#249: from the text, with chips removed, or from the AI). */
export function cookWithItems(
  recipes: readonly PreparedRecipe[],
  items: readonly string[],
  loose = false,
): CookMatch[] {
  const typed = correctTypos(wordsOfItems(items), vocabulary(recipes), KEEP);
  if (!typed.length) return [];
  const have = withSingleWords(typed, loose);
  return recipes
    .map((r) => matchRecipe(r, have))
    .filter((m): m is CookMatch => !!m)
    .sort(
      (a, b) =>
        a.missing.length - b.missing.length ||
        b.have - a.have ||
        a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
    );
}
