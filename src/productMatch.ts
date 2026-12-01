// Matching a shopping list item to the products of a retailer (issue #238, ADR 0012, price design section 4): "Zwiebeln" meets
// "Gemüsezwiebeln 2 kg" and "Mehl" meets "Weizenmehl Type 405", never "Röstzwiebeln", "Zwiebelbrot", "Tomatenmark" for "Tomaten" or
// "Weizenmehl" for "Dinkelmehl". The rule is the one of the rest of the plugin, when in doubt different (a wrong price is worse than
// none), and has these parts:
// - Words: the item's key words (ingredientKey) must each be met by a product word that equals it, or ends with it behind a stem of
//   at least 4 letters (German compounds: the last part decides). A word that only starts with it ("Zwiebelbrot") does not count. So
//   a more specific product fits a general item, never the other way round. Kind words of the item ("rote") must be met exactly.
// - Guards: the aisle of the title (aisleOf) must be the item's unless one of them is "other"; processed forms (Mark, Chips, passiert,
//   röst-, back-, ...) and other kinds (Hafer-, Kokos-, ...) are rejected unless the item has them; Type and percent numbers of the item
//   must stand in the title.
// - Score: fewer extra words is better, so a generic product fits a generic item best; a product whose amount kind fits the need
//   (weight, volume, pieces) scores higher. The best few per store are kept.
// Pure, no Obsidian, no network. The list's amount is not needed except its unit. Tested in tests/productMatch.test.ts.

import { aisleOf, type AisleId } from "./aisles";
import { ingredientKey } from "./ingredientKey";
import { normalize } from "./ingredientWords";
import { baseUnit } from "./units";
import {
  CAPS_KEEP,
  KIND_STEMS,
  KIND_WORDS,
  MARKETING_WORDS,
  PROCESSED_PREFIXES,
  PROCESSED_WORDS,
  SIZE_WORDS,
} from "./productMatchWords";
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
export interface MatchNeed {
  unit?: string;
}

export const TOP_PER_STORE = 3;
/** A product below this score is no candidate (a word met only through a long compound and with many extra words). */
export const MIN_SCORE = 30;

const EXTRA_COST = 12;
const COMPOUND_COST = 8;
const FIT_BONUS = 10;
const PIECE_BONUS = 3;

/** Plural and case endings cut from both sides of a comparison ("sahne" and "schlagsahne" meet at "sah"). */
const tail = (w: string) => w.replace(/(?:en|e|n)$/, "");

/** One word as ingredientKey writes it (synonyms, plurals), endings cut; "" for a word the key drops as noise. */
const canon = (w: string): string => tail(ingredientKey(w).replace(/\s+/g, ""));

const wordSet = (list: readonly string[]): Set<string> => new Set(list.map((w) => normalize(w)));
const SIZE = wordSet(SIZE_WORDS);
const MARKETING = wordSet(MARKETING_WORDS);
const processedKey = (w: string): string => canon(w) || tail(normalize(w));
const PROCESSED = new Set(PROCESSED_WORDS.map(processedKey));
const FROZEN = new Set(["tk", "tiefgekuhlt", "gefroren", "frozen"].map(processedKey));
const PREFIXES = PROCESSED_PREFIXES.map(normalize);
const STEMS = KIND_STEMS.map(normalize);
const KINDS = new Set(KIND_WORDS.map((w) => tail(ingredientKey(w) || normalize(w))));

const NUMBERS = /(?:type|typ)\s*(\d{3,4})|(\d+(?:[.,]\d+)?)\s*%/giu;
/** Type and percent numbers of a text ("Type 405" t405, "3,5 %" p3.5), the ones a title must repeat. */
function numbersOf(text: string): string[] {
  return [...text.matchAll(NUMBERS)].map((m) => (m[1] ? `t${m[1]}` : `p${m[2].replace(",", ".")}`));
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
  /** The words with a meaning, in order: folded as written, and the key form (endings cut). */
  words: { raw: string; key: string }[];
  /** Words of two neighbours written together ("h" and "milch" make "hmilch"), for the word rule only. */
  joined: { key: string; at: number }[];
  numbers: string[];
  /** The pack the amount kind is read from. */
  amount?: string;
}

/** A size in the title ("2 kg", "500 g", "0,75 l") in the Amount syntax; undefined when there is none. */
function titleAmount(title: string): string | undefined {
  const m = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)(?![\p{L}])/iu.exec(title);
  return m ? `${m[1]} ${m[2]}` : undefined;
}

/** A retailer product ready to be matched against any number of items. */
export function prepareProduct(p: MatchProduct): PreparedProduct {
  const title = withoutBrand(p.title, p.brand);
  const words: PreparedProduct["words"] = [];
  for (const raw of foldName(title).split(" ")) {
    if (raw.length < 2 || /^\d/.test(raw) || SIZE.has(raw) || MARKETING.has(raw)) continue;
    words.push({ raw, key: canon(raw) || tail(raw) });
  }
  const joined = words.slice(1).map((w, i) => ({ key: canon(words[i].raw + w.raw), at: i }));
  return {
    title: p.title,
    aisle: aisleOf(title),
    words,
    joined: joined.filter((j) => j.key),
    numbers: numbersOf(title),
    amount: p.amount ?? titleAmount(title),
  };
}

export interface PreparedItem {
  /** The key words, endings cut: numbers and size words are no words of the item. */
  words: string[];
  /** The words that name a kind ("rot"): the product must have the very word. */
  kinds: Set<string>;
  numbers: string[];
  aisle: AisleId;
  unit?: string;
}

/** A list item (its name as written, or its key) ready to be matched; `unit` is the unit of its line, it decides the aisle of a "1 Dose". */
export function prepareItem(name: string, unit?: string): PreparedItem {
  const plain = name.replace(NUMBERS, " ").replace(/\bfett\b/giu, " ");
  const words = ingredientKey(plain)
    .split(" ")
    .filter((w) => w && !/\d/.test(w) && !SIZE.has(w))
    .map(tail)
    .filter(Boolean);
  const kinds = new Set(words.filter((w) => KINDS.has(w)));
  return { words, kinds, numbers: numbersOf(name), aisle: aisleOf(name, unit), unit };
}

/** The word of the item meets the word of the product: equal, or the product word ends with it behind a stem of 4 letters or more. */
const equal = (item: string, word: string): boolean => word === item;
const compound = (item: string, word: string): boolean =>
  item.length >= 2 && word.length - item.length >= 4 && word.endsWith(item);

/** Is the item's own word the processed form / kind / prefix: the item has a word that starts with or ends with it. */
const itemHas = (item: PreparedItem, part: string, how: "start" | "end"): boolean =>
  item.words.some((w) => (how === "start" ? w.startsWith(part) : w.endsWith(part)));

/** Does a guard reject the product: a processed form, another kind or a processed beginning the item does not have. */
function rejected(item: PreparedItem, p: PreparedProduct): boolean {
  for (const { raw, key } of p.words) {
    const exempt =
      (FROZEN.has(key) && item.aisle === "frozen") || item.words.some((w) => w.startsWith(key) || w.endsWith(key));
    if (PROCESSED.has(key) && !exempt) return true;
    if (!item.words.includes(key)) {
      if (PREFIXES.some((x) => raw.startsWith(x) && !itemHas(item, tail(x), "start"))) return true;
      if (STEMS.some((x) => raw.startsWith(x) && raw.length > x.length && !itemHas(item, tail(x), "start")))
        return true;
    }
  }
  return !item.numbers.every((n) => p.numbers.includes(n));
}

/**
 * The aisle guard: the title's aisle is the item's, or one of them is "other". A title with a flavour or an addition ("Tomatensauce
 * Basilikum") may have another aisle than the words that met the item, so those are asked too, but never against frozen.
 */
function aisleFits(item: PreparedItem, p: PreparedProduct, used: Set<number>): boolean {
  if (item.aisle === "other" || p.aisle === "other" || p.aisle === item.aisle) return true;
  if (p.aisle === "frozen") return false;
  const head = aisleOf([...used].map((n) => p.words[n].raw).join(" "));
  return head === "other" || head === item.aisle;
}

/** The cost of meeting each item word, or null when one is not met: 0 for an equal word, a bit for a compound; `used` are the product words taken. */
function wordCost(item: PreparedItem, p: PreparedProduct, used: Set<number>): number | null {
  let cost = 0;
  for (const w of item.words) {
    const exact = p.words.findIndex((x) => equal(w, x.key));
    const asJoined = p.joined.find((j) => equal(w, j.key));
    if (exact >= 0 || asJoined) {
      if (exact >= 0) used.add(exact);
      else if (asJoined) [asJoined.at, asJoined.at + 1].forEach((n) => used.add(n));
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
  if (!item.words.length || rejected(item, p)) return null;
  const used = new Set<number>();
  const cost = wordCost(item, p, used);
  if (cost === null || !aisleFits(item, p, used)) return null;
  const score = 100 - cost - (p.words.length - used.size) * EXTRA_COST + fitBonus(item, p);
  return score >= MIN_SCORE ? score : null;
}

/** The best products for an item, best first (a tie keeps the order of the products), at most `limit`. */
export function matchProducts<T extends MatchProduct>(
  item: PreparedItem | string,
  products: readonly T[],
  limit = TOP_PER_STORE,
  need?: MatchNeed,
): ProductMatch<T>[] {
  const wanted = typeof item === "string" ? prepareItem(item, need?.unit) : item;
  return products
    .flatMap((product, order) => {
      const score = scoreProduct(wanted, prepareProduct(product));
      return score === null ? [] : [{ product, score, order }];
    })
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map(({ product, score }) => ({ product, score }));
}

/** The best products per store for an item: a map from the store id to its top matches (stores without a match are left out). */
export function matchPerStore<T extends MatchProduct & { store: string }>(
  item: PreparedItem | string,
  products: readonly T[],
  limit = TOP_PER_STORE,
  need?: MatchNeed,
): Map<string, ProductMatch<T>[]> {
  const wanted = typeof item === "string" ? prepareItem(item, need?.unit) : item;
  const byStore = new Map<string, T[]>();
  for (const p of products) byStore.set(p.store, [...(byStore.get(p.store) ?? []), p]);
  const out = new Map<string, ProductMatch<T>[]>();
  for (const [store, list] of byStore) {
    const top = matchProducts(wanted, list, limit);
    if (top.length) out.set(store, top);
  }
  return out;
}
