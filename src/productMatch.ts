// Matching a shopping list item to the products of a retailer (issue #238, ADR 0012, price design section 4): "Zwiebeln" meets
// "Gemüsezwiebeln 2 kg" and "Mehl" meets "Weizenmehl Type 405", never "Röstzwiebeln", "Zwiebelbrot", "Tomatenmark" for "Tomaten" or
// "Weizenmehl" for "Dinkelmehl". The rule is the one of the rest of the plugin, when in doubt different (a wrong price is worse than
// none), and has these parts:
// - Words: the item's key words (ingredientKey) must each be met by a product word that equals it, or ends with it behind a stem of
//   at least 4 letters (German compounds: the last part decides). A word that only starts with it ("Zwiebelbrot") does not count. So
//   a more specific product fits a general item, never the other way round (one exception, the split spice compound, see spiceForm.ts). Kind words of the item ("rote") must be met exactly. A
//   free word right before a word equal to the item ("Dinkel Mehl", "Kräuter-Butter") counts like a compound prefix. A
//   compound does not count when its beginning names another thing (Lauch-, Süß-, Puder-, Knoblauch-), and a short item (Ei, Öl, Käse)
//   takes only the compounds of a short list. For items with a list of sorts (SORTS: Mehl, Zucker, Tomate, ...) that list is
//   the only one ("Dinkelmehl", "Paniermehl", "Traubenzucker" are no Mehl/Zucker); other items use the blocklists.
// - Guards: the aisle of the title (aisleOf) must be the item's unless one of them is "other"; a foreign aisle that only a flavour word
//   causes ("Tomatensauce Basilikum") is ignored, any other ("Milch Schokolade", "Erdbeer Joghurt", "Tomaten Dose") rejects; processed forms (Mark, Chips, passiert,
//   röst-, back-, ...) and other kinds (Hafer-, Kokos-, ...) are rejected unless the item has them; Type and percent numbers of the item
//   must stand in the title; a kind or state word only the product has ("saure", "stückig", "geschält") rejects it. The same words
//   are dropped on both sides (sizes, marketing, private labels and neutral adjectives: "Ja! Mehl", "Fettarme Milch"; the `brand` field is
//   optional, without it only leading ALL-CAPS words are taken for a brand: "frische Hefe" meets "Frische Hefe 42 g" and "Frischhefe"). A processed beginning
//   (röst-, back-) rejects only the word that met the item, not a free adjective ("backstark").
// - Score: fewer extra words is better, so a generic product fits a generic item best; a product whose amount kind fits the need
//   (weight, volume, pieces) scores higher. Per store the best `limit` score bands (one extra word wide) are kept, and every product of such a band, at
//   most MAX_PER_STORE: the cheapest of nearly equal products must reach the price check, so a caller passes `compare` (price), it orders
//   within a band and so decides a cut by the cap; without it the cut is by the order of the catalog. A catalog is prepared once (`prepareCatalog`) and then matched against any number of items.
// Pure, no Obsidian, no network. The list's amount is not needed except its unit. Tested in tests/productMatch.test.ts.

import { aisleOf, type AisleId } from "./aisles";
import { containerIn, isOptionalStem, optionalAllowed, optionalBonus, withoutContainer } from "./buyName";
import { splitOr } from "./buyOr";
import { splitTitleOr } from "./productOr";
import { aliasVariants } from "./productAlias";
import { flourTypes } from "./flourType";
import { ingredientKey } from "./ingredientKey";
import { splitSpiceForm } from "./spiceForm";
import { normalize, SORTS, tail } from "./ingredientWords";
import { baseUnit } from "./units";
import {
  CAPS_KEEP,
  FLAVOUR_WORDS,
  KIND_WORDS,
  MARKETING_WORDS,
  MATCH_SORTS,
  NEUTRAL_WORDS,
  SHORT_SORTS,
  SIZE_WORDS,
} from "./productMatchWords";
import {
  aisleFits,
  canon,
  freshYeastForPacket,
  rejected,
  rejectedBeginning,
  DIFFERENT,
  isNonFood,
  STEMS,
} from "./productGuards";
import { countUnit, parseAmount } from "./shopAmount";
import { foldName } from "./shopPrices";

/** What the matcher reads of a retailer product; the caller's own type may carry more (it comes back unchanged). */
export interface MatchProduct {
  title: string;
  brand?: string;
  /** The pack in the Amount syntax ("500 g", "per kg"); without it the size in the title is tried. */
  amount?: string;
}

export interface ProductMatch<T extends MatchProduct> {
  product: T;
  /** Higher is better; above `MIN_SCORE`. */
  score: number;
}

/** The unit of the need of the list line ("g", "ml", "Stück"); empty or none: no amount kind is checked. */
export interface MatchNeed<T extends MatchProduct = MatchProduct> {
  unit?: string;
  /** Decides between products of the same score before the per-store cap (the cheapest first); without it catalog order decides there. */
  compare?: (a: T, b: T) => number;
}

/** How many score bands are kept per store (all products of a band stay, up to `MAX_PER_STORE`). */
export const TOP_PER_STORE = 3;
/** The most products kept per store, whatever the levels (a store with hundreds of equal titles). */
export const MAX_PER_STORE = 24;
/** A product below this score is no candidate (a word met only through a long compound and with many extra words). */
export const MIN_SCORE = 30;

const EXTRA_COST = 12;
/** Scores closer than this (one extra word) are one band. */
const BAND = EXTRA_COST;
const COMPOUND_COST = 8;
const FIT_BONUS = 10;
const PIECE_BONUS = 3;
/** A product that has a preparation word of the item ("gemahlen") scores a little higher; it never makes up for a missing word. */
const OPTIONAL_BONUS = 4;

const wordSet = (list: readonly string[]): Set<string> => new Set(list.map((w) => normalize(w)));
const SIZE = wordSet(SIZE_WORDS);
const MARKETING = wordSet([...MARKETING_WORDS, ...NEUTRAL_WORDS]);
const FLAVOUR = wordSet(FLAVOUR_WORDS);
const SHORT = SHORT_SORTS.map(([head, firsts]) => ({ head: tail(ingredientKey(head)), firsts: firsts.map(normalize) }));
/** Items whose compounds are a positive list: only "Weizenmehl" is "Mehl", never "Dinkelmehl", "Paniermehl" or "Traubenzucker". */
const SORT_HEADS = [...SORTS, ...MATCH_SORTS].map(([head, firsts]) => ({
  head: tail(ingredientKey(head)),
  firsts: firsts.map(normalize),
}));
const KINDS = new Set(KIND_WORDS.map((w) => tail(ingredientKey(w) || normalize(w))));
/** A kind word as a product writes it ("rote", "Roter", "Weißes": the key form or with the ending of a declined adjective). */
const isKind = (key: string): boolean => KINDS.has(key) || (/(er|es|em)$/.test(key) && KINDS.has(key.slice(0, -2)));

const PERCENT = /(\d+(?:[.,]\d+)?)\s*%/giu;
/** Type and percent numbers of a text ("Type 405" t405, "3,5 %" p3.5), the ones a title must repeat. */
function numbersOf(text: string): string[] {
  return [...flourTypes(text), ...[...text.matchAll(PERCENT)].map((m) => `p${m[1].replace(",", ".")}`)];
}

/** The title without its brand: the brand's words, else leading ALL-CAPS words ("PENNY Zwiebeln"; TK, BIO and XXL stay). */
function withoutBrand(title: string, brand?: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const own = foldName(brand ?? "")
    .split(" ")
    .filter(Boolean);
  if (own.length) {
    const folded = words.map((w) => foldName(w));
    for (let i = 0; i + own.length <= words.length; i++)
      if (own.every((b, n) => folded[i + n] === b))
        return [...words.slice(0, i), ...words.slice(i + own.length)].join(" ");
    return title;
  }
  const caps = (w: string) => /^\p{Lu}{2,}$/u.test(w) && !CAPS_KEEP.includes(w);
  let n = 0;
  while (n < words.length && caps(words[n])) n++;
  return n > 0 && n < words.length ? words.slice(n).join(" ") : title;
}

export interface PreparedProduct {
  title: string;
  aisle: AisleId;
  /** The aisle of the title without its flavour words ("Tomatensauce Basilikum" reads as cans, not as the herb's produce). */
  core: AisleId;
  /** The words with a meaning, in order: folded as written, and the key form (endings cut). */
  words: { raw: string; key: string }[];
  /** Words of two neighbours written together ("h" and "milch" make "hmilch"), for the word rule only. */
  joined: { key: string; at: number }[];
  numbers: string[];
  /** A word of the title makes it no food (`NON_FOOD_PARTS`): no food item meets it. */
  nonFood: boolean;
  /** The pack the amount kind is read from. */
  amount?: string;
  /** A title with "oder" offers several products: each part is prepared on its own and only the best part counts (src/productOr.ts). */
  parts?: PreparedProduct[];
}

/** A size in the title ("2 kg", "500 g", "0,75 l") in the Amount syntax; undefined when there is none. */
function titleAmount(title: string): string | undefined {
  const m = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)(?![\p{L}])/iu.exec(title);
  return m ? `${m[1]} ${m[2]}` : undefined;
}

/** A retailer product ready to be matched against any number of items. */
export function prepareProduct(p: MatchProduct): PreparedProduct {
  const title = withoutBrand(p.title, p.brand);
  const amount = p.amount ?? titleAmount(title);
  const numbers = numbersOf(title);
  const whole = prepareText(p.title, title, amount, numbers);
  const parts = splitTitleOr(title, (w) => isKind(canon(foldName(w)))).map((text) =>
    prepareText(p.title, text, amount, numbers),
  );
  return parts.length ? { ...whole, parts } : whole;
}

/** One text of a product ready: the whole title, or one part of an offer with "oder" (which keeps the size and numbers of the title). */
function prepareText(full: string, title: string, amount: string | undefined, numbers: string[]): PreparedProduct {
  const words: PreparedProduct["words"] = [];
  for (const raw of foldName(title).split(" ")) {
    if (raw.length < 2 || /^\d/.test(raw) || SIZE.has(raw) || MARKETING.has(raw)) continue;
    words.push({ raw, key: canon(raw) || tail(raw) });
  }
  const joined = words.slice(1).map((w, i) => ({ key: canon(words[i].raw + w.raw), at: i }));
  const aisle = aisleOf(title);
  const plain = words.filter((w) => !FLAVOUR.has(w.raw));
  return {
    title: full,
    aisle,
    core: plain.length === words.length ? aisle : aisleOf(plain.map((w) => w.raw).join(" ")),
    words,
    joined: joined.filter((j) => j.key),
    numbers,
    nonFood: isNonFood(words, amount),
    amount,
  };
}

export interface PreparedItem {
  /** The key words, endings cut: numbers and size words are no words of the item. */
  words: string[];
  /** Preparation words of the buy name ("gemahlen", "gerieben"): a product may have them (a bonus), it need not (src/buyName.ts). */
  optional: string[];
  /** The words that name a kind ("rot"): the product must have the very word. */
  kinds: Set<string>;
  numbers: string[];
  aisle: AisleId;
  unit?: string;
  /** A spice compound was split ("Paprikapulver"): only a product of the aisle "spices" meets it (src/spiceForm.ts). */
  spice?: boolean;
  /** The forms cut off ("pulver", "flock", "korner"); a title that says the opposite form is rejected. */
  forms?: string[];
  /** The split heads with the compound as written ("paprika" → "paprikapulver"): a title that writes the compound whole meets it as well. */
  whole?: Record<string, string>;
  /** The item read with an alias of its words (src/productAlias.ts): the shelf name of the same product; each is scored as well. */
  variants?: PreparedItem[];
  /** Words of a product title that rule it out for this alias variant (src/productAlias.ts). */
  veto?: string[];
  /** When set, the only free words a product title may carry beside the alias words (src/productAlias.ts). */
  only?: string[];
}

/**
 * A list item (its name as written, or its key) ready to be matched; `unit` is the unit of its line, it decides the aisle of a "1 Dose".
 * Only the main name is read: an alternative ("... oder Margarine") is another call (src/buyName.ts). Preparation words are optional.
 */
export function prepareItem(name: string, unit?: string): PreparedItem {
  const head = splitOr(name)[0];
  // "Kichererbsen aus der Dose": the container is the hint for the aisle (like "1 Dose"), not words of the item.
  const container = containerIn(head);
  const plain = withoutContainer(head)
    .replace(PERCENT, " ")
    .replace(/\bfett\b/giu, " ");
  const all = ingredientKey(plain)
    .split(" ")
    .filter((w) => w && !/\d/.test(w) && !SIZE.has(w) && !MARKETING.has(w))
    .map(tail)
    .filter(Boolean);
  const forms: string[] = [];
  const whole: Record<string, string> = {};
  const parts = all.map((w) => {
    const split = splitSpiceForm(w);
    if (split) {
      forms.push(split.form);
      whole[split.head] = w;
    }
    return split?.head ?? w;
  });
  const required = parts.filter((w) => !isOptionalStem(w));
  // Preparation is optional only for a plain noun (a spice); "gehackt" alone, or with a tomato, keeps it as a word of the item.
  const open = required.length > 0 && optionalAllowed(required);
  const words = open ? required : parts;
  const optional = [...(open ? parts.filter(isOptionalStem) : []), ...forms];
  const kinds = new Set(words.filter((w) => KINDS.has(w)));
  const item: PreparedItem = {
    words,
    optional,
    kinds,
    numbers: numbersOf(head),
    aisle: aisleOf(name, container ?? unit),
    unit,
    ...(forms.length ? { spice: true, whole, forms } : {}),
  };
  const variants = aliasVariants(words).map((v) => ({
    ...item,
    words: v.words,
    kinds: new Set([...kinds, ...v.exact]),
    veto: v.veto,
    only: v.only,
  }));
  return variants.length ? { ...item, variants } : item;
}

/** The word of the item meets the word of the product: equal, or the product word ends with it behind a stem of 4 letters or more. */
const equal = (item: string, word: string): boolean => word === item;
function prefixAllowed(item: string, prefix: string): boolean {
  if (item.length < 4) return SHORT.some((s) => s.head === item && s.firsts.some((f) => prefix.startsWith(f)));
  // An item with a list of sorts takes only those, the whole prefix must be one of them ("Weizenvollkorn" is none).
  // The lists of cook-from-home and of the matcher for one head add up ("Paprika": spitz, gemüse and rosen).
  const sorts = SORT_HEADS.filter((s) => s.head === item);
  if (sorts.length) return sorts.some((s) => s.firsts.includes(prefix));
  // "Knoblauch" is no "Lauch" although its kind stem is the whole word; "Lauchzwiebeln", "Süßkartoffeln", "Puderzucker" name another thing.
  const whole = prefix + item;
  return !DIFFERENT.some((x) => whole.startsWith(x)) && !STEMS.some((x) => whole.startsWith(x));
}

/** "Ungesalzen" is no "Salz" (a spread, not the spice); "Gemüsebrühe", "Geflügelwürstchen" and "Genießerschinken" keep their "ge". */
const UNGE = "unge";
function compound(item: string, word: string): boolean {
  if (word.length - item.length < 4 || !word.endsWith(item) || word.startsWith(UNGE)) return false;
  return prefixAllowed(item, word.slice(0, word.length - item.length));
}

/**
 * A free word right before a word that equals the item ("Dinkel Mehl", "Kräuter Butter") is a prefix like in a compound. A kind word
 * ("Braune Eier", "Roter") and a word of the item itself are no prefix. Only the head words are asked, not the kind words of the item.
 */
function freeBefore(item: PreparedItem, p: PreparedProduct, w: string, at: number): boolean {
  const before = p.words[at - 1];
  if (!before || item.words.includes(before.key) || isKind(before.key)) return true;
  return prefixAllowed(w, before.raw);
}

/** The cost of meeting each item word, or null when one is not met: 0 for an equal word, a bit for a compound; `used` are the product words taken. */
function wordCost(item: PreparedItem, p: PreparedProduct, used: Set<number>): number | null {
  let cost = 0;
  for (const w of item.words) {
    let exact = p.words.findIndex((x) => equal(w, x.key));
    if (exact < 0 && item.whole?.[w]) exact = p.words.findIndex((x) => equal(item.whole?.[w] ?? "", x.key));
    const asJoined = p.joined.find((j) => equal(w, j.key));
    if (exact >= 0 || asJoined) {
      if (exact >= 0) {
        if (!item.kinds.has(w) && !freeBefore(item, p, w, exact)) return null;
        used.add(exact);
      } else if (asJoined) [asJoined.at, asJoined.at + 1].forEach((n) => used.add(n));
      continue;
    }
    const part = item.kinds.has(w) ? -1 : p.words.findIndex((x) => compound(w, x.key));
    if (part < 0) return null;
    used.add(part);
    cost += COMPOUND_COST;
  }
  return cost;
}

/** The bonus for an amount that fits the need: weight against weight, volume against volume; pieces against weight a little. */
function fitBonus(item: PreparedItem, p: PreparedProduct): number {
  const pack = p.amount && item.unit ? parseAmount(p.amount) : null;
  if (!pack) return 0;
  const need = baseUnit(countUnit(item.unit))[0];
  const have = baseUnit(countUnit(pack.unit))[0];
  if (need && need === have) return FIT_BONUS;
  return !need && have === "g" ? PIECE_BONUS : 0;
}

/** The score of a product for an item, or null when it is no match. */
export function scoreProduct(item: PreparedItem, p: PreparedProduct): number | null {
  // An offer with "oder": the aisle of the whole title must fit as well ("Vollmilch-Schokolade oder Karamell-Bonbons" is sweets, not milk).
  if (p.parts) return scoreParts(item, p, p.parts);
  if (!item.variants) return scoreWords(item, p);
  // The item's own reading follows the veto words and the allowlist of its alias too: a title with the recipe name itself
  // and a word of another product ("Fior di Latte gerieben") is no match either.
  const { veto, only } = item.variants[0];
  const own = scoreWords({ ...item, veto, only }, p);
  return item.variants.reduce<number | null>((best, v) => {
    const s = scoreWords(v, p);
    return s !== null && (best === null || s > best) ? s : best;
  }, own);
}

/** A title word that is a veto word of the alias, or begins with one (a stem of 4 letters or more): another product. */
function vetoed(item: PreparedItem, p: PreparedProduct): boolean {
  const veto = item.veto;
  if (!veto?.length) return false;
  const hit = (k: string): boolean => veto.some((v) => k === v || (v.length >= 4 && k.startsWith(v)));
  return p.words.some((w) => hit(w.key) || hit(canon(w.raw)));
}

function scoreWords(item: PreparedItem, p: PreparedProduct): number | null {
  if (!item.words.length || rejected(item, p) || freshYeastForPacket(item, p)) return null;
  if (vetoed(item, p)) return null;
  const used = new Set<number>();
  const cost = wordCost(item, p, used);
  if (cost !== null && item.only && p.words.some((w, i) => !used.has(i) && !item.only?.includes(w.key))) return null;
  if (cost === null || rejectedBeginning(item, p, used) || !aisleFits(item, p)) return null;
  const bonus = optionalBonus(item.optional, p.words, used, OPTIONAL_BONUS);
  const score = 100 - cost - (p.words.length - used.size) * EXTRA_COST + fitBonus(item, p) + bonus;
  return score >= MIN_SCORE ? score : null;
}

/** A product of the caller with its preparation: the work is done once per catalog and reused for every item. */
export interface CatalogEntry<T extends MatchProduct> {
  product: T;
  prepared: PreparedProduct;
}

/** Prepares the products of a catalog once; pass the result to `matchPrepared` and `matchPerStorePrepared` for each item. */
export const prepareCatalog = <T extends MatchProduct>(products: readonly T[]): CatalogEntry<T>[] =>
  products.map((product) => ({ product, prepared: prepareProduct(product) }));

/** The matches of an item in a prepared catalog: the best `limit` score levels, best first, all products of a level (see the head). */
export function matchPrepared<T extends MatchProduct>(
  item: PreparedItem | string,
  catalog: readonly CatalogEntry<T>[],
  limit = TOP_PER_STORE,
  need?: MatchNeed<T>,
): ProductMatch<T>[] {
  const wanted = typeof item === "string" ? prepareItem(item, need?.unit) : item;
  const found: ProductMatch<T>[] = [];
  for (const { product, prepared } of catalog) {
    const score = scoreProduct(wanted, prepared);
    if (score !== null) found.push({ product, score });
  }
  // Scores within one band (one extra word wide, counted down from the best) are as good as equal: the caller's `compare` (the cheapest
  // first) orders them before the cap, so a cheap generic product is not cut off by a fine score difference. Without it the score does.
  const { compare } = need ?? {};
  const top = found.reduce((best, m) => Math.max(best, m.score), 0);
  const band = (m: ProductMatch<T>): number => Math.floor((top - m.score) / BAND);
  found.sort((a, b) => band(a) - band(b) || (compare ? compare(a.product, b.product) : 0) || b.score - a.score);
  const last = Math.max(limit, 1) - 1;
  return found.filter((m) => band(m) <= last).slice(0, MAX_PER_STORE);
}

/** The best products for an item among products not prepared yet (prepares them; use `prepareCatalog` for many items). */
export const matchProducts = <T extends MatchProduct>(
  item: PreparedItem | string,
  products: readonly T[],
  limit = TOP_PER_STORE,
  need?: MatchNeed<T>,
): ProductMatch<T>[] => matchPrepared(item, prepareCatalog(products), limit, need);

/** The best products per store for an item in a prepared catalog: store id to its matches (stores without a match are left out). */
export function matchPerStorePrepared<T extends MatchProduct & { store: string }>(
  item: PreparedItem | string,
  catalog: readonly CatalogEntry<T>[],
  limit = TOP_PER_STORE,
  need?: MatchNeed<T>,
): Map<string, ProductMatch<T>[]> {
  const wanted = typeof item === "string" ? prepareItem(item, need?.unit) : item;
  const byStore = new Map<string, CatalogEntry<T>[]>();
  for (const e of catalog) {
    const list = byStore.get(e.product.store);
    if (list) list.push(e);
    else byStore.set(e.product.store, [e]);
  }
  const out = new Map<string, ProductMatch<T>[]>();
  for (const [store, list] of byStore) {
    const top = matchPrepared(wanted, list, limit, need);
    if (top.length) out.set(store, top);
  }
  return out;
}

/** The same for products not prepared yet. */
export const matchPerStore = <T extends MatchProduct & { store: string }>(
  item: PreparedItem | string,
  products: readonly T[],
  limit = TOP_PER_STORE,
  need?: MatchNeed<T>,
): Map<string, ProductMatch<T>[]> => matchPerStorePrepared(item, prepareCatalog(products), limit, need);

/**
 * The best part of an offer with "oder". What holds for the whole title holds for every part: no non-food word and no processing word
 * anywhere ("Geräucherter Lachs oder Forelle", "Tomaten oder Paprika getrocknet"), the aisle of the whole title, and no part in the cans aisle for
 * an item of another aisle ("Tomaten, Pizzasauce oder Tomatenmark" is a range with cans, no offer of fresh tomatoes).
 */
function scoreParts(item: PreparedItem, p: PreparedProduct, parts: PreparedProduct[]): number | null {
  const cans = item.aisle !== "cans" && item.aisle !== "other" && parts.some((part) => part.aisle === "cans");
  if (!aisleFits(item, p) || rejected(item, p) || cans) return null;
  return bestOf(parts.map((part) => scoreProduct(item, part)));
}

/** The best of several scores; null when no part is a match. */
function bestOf(scores: (number | null)[]): number | null {
  const found = scores.filter((s): s is number => s !== null);
  return found.length ? Math.max(...found) : null;
}
