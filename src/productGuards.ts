// The guards of the product match (src/productMatch.ts): processed forms, beginnings that change the product, non-food titles and the
// aisle. Pure; tested through tests/productMatch.test.ts.
import { STEMS } from "./compoundSorts";
import { ingredientKeyUncached } from "./ingredientKey";
import { normalize, tail } from "./ingredientWords";
import { EMPTY_MILLS, PLAIN_COMPOUNDS, NON_FOOD_PARTS, PROCESSED_PREFIXES, PROCESSED_WORDS } from "./productMatchWords";
import { parseAmount, titleAmount } from "./shopAmount";
import { foldName } from "./shopPrices";
import { isPacketUnit } from "./unitConversion";
import type { PreparedItem, PreparedProduct } from "./productMatch";
import { formClashes, spiceClashes } from "./spiceForm";

/** The words of a catalog are thousands of different ones: they get a memo of their own, the shared ingredientKey cache stays for the list. */
const CANON = new Map<string, string>();
const CANON_MAX = 20000;

/** One word as ingredientKey writes it (synonyms, plurals), endings cut; "" for a word the key drops as noise. */
export const canon = (w: string): string => {
  let out = CANON.get(w);
  if (out === undefined) {
    out = tail(ingredientKeyUncached(w).replace(/\s+/g, ""));
    if (CANON.size >= CANON_MAX) CANON.clear();
    CANON.set(w, out);
  }
  return out;
};

const processedKey = (w: string): string => canon(w) || tail(normalize(w));
const PROCESSED = new Set(PROCESSED_WORDS.map(processedKey));
/** Words that make another product only on a drink ("Cola Mix" is a mixed drink); "Paprika Mix" or "Beeren Mix" are the produce itself. */
const DRINK_ONLY = new Set(["mix"].map(processedKey));
const FROZEN = new Set(["tk", "tiefgekuhlt", "gefroren", "frozen"].map(processedKey));
const PREFIXES = PROCESSED_PREFIXES.map(normalize);
const NON_FOOD = NON_FOOD_PARTS.map(normalize);
const PLAIN = PLAIN_COMPOUNDS.map(normalize);
const MILLS = EMPTY_MILLS.map(normalize);
/** The same parts as an item's word stems ("seife" as "seif"), so that "Seife" and "Flüssigseife" name the thing themselves. */
const NON_FOOD_STEMS = NON_FOOD.map((x) => tail(x) || x);

/** Do these (folded) words of a title make it no food; `amount` is its pack, an empty mill has none? */
export const isNonFood = (words: readonly { raw: string }[], amount?: string): boolean =>
  words.some((w) => NON_FOOD.some((x) => w.raw.includes(x))) || (!amount && words.some((w) => MILLS.includes(w.raw)));

/** Does the item itself name a non-food thing (a hand-written "Spülmittel", "Seife")? Then such a title is no reason to reject. */
const namesNonFood = (words: readonly string[]): boolean =>
  words.some((w) => NON_FOOD_STEMS.some((x) => w.includes(x)) || NON_FOOD.some((x) => w.includes(x)));
/** Is the item's own word the processed form / kind / prefix: the item has a word that starts with or ends with it. */
const itemHas = (item: PreparedItem, part: string, how: "start" | "end"): boolean =>
  item.words.some((w) => (how === "start" ? w.startsWith(part) : w.endsWith(part)));

/** Does a guard reject the product: a processed form the item does not have, or a percent the title lacks / a Type it contradicts. */
export function rejected(item: PreparedItem, p: PreparedProduct): boolean {
  if (p.nonFood && !namesNonFood(item.words)) return true;
  const raws = p.words.map((w) => w.raw);
  if (formClashes(item.forms, raws) || (item.spice && spiceClashes(raws))) return true;
  for (const { key } of p.words) {
    const exempt =
      (FROZEN.has(key) && item.aisle === "frozen") ||
      [...item.words, ...item.optional].some((w) => w.startsWith(key) || w.endsWith(key));
    if (PROCESSED.has(key) && !exempt) return true;
    if (DRINK_ONLY.has(key) && item.aisle === "drinks" && !exempt) return true;
  }
  return !item.numbers.every((n) => numberFits(n, p.numbers));
}

/** A percent of the item must be in the title; a flour Type is only contradicted: a title without any Type ("Weizenmehl") leaves it open. */
const numberFits = (n: string, title: readonly string[]): boolean =>
  title.includes(n) || (n.startsWith("t") && !title.some((x) => x.startsWith("t")));

/**
 * Does the beginning of a word that met the item change the product ("Röstzwiebeln", "Hafermilch"): only the words in `used` count, so
 * a free adjective ("backstark", "zum Backen") does not reject "Weizenmehl". A word that is a prefix on its own ("Trocken Hefe") does.
 */
export function rejectedBeginning(item: PreparedItem, p: PreparedProduct, used: Set<number>): boolean {
  return p.words.some(({ raw, key }, n) => {
    if (item.words.includes(key) || PLAIN.some((x) => raw.startsWith(x))) return false;
    const taken = used.has(n);
    return (
      PREFIXES.some((x) => (taken ? raw.startsWith(x) : raw === x) && !itemHas(item, tail(x), "start")) ||
      (taken && STEMS.some((x) => raw.startsWith(x) && raw.length > x.length && !itemHas(item, tail(x), "start")))
    );
  });
}

/** The cube of fresh yeast: 42 g, or a few of them in a pack (the amount column or the size in the title). */
const isCubeSize = (amount?: string): boolean => {
  const a = amount ? parseAmount(amount) : null;
  return !!a && !a.loose && a.unit === "g" && a.size >= 42 && Number.isInteger(a.size / 42);
};

/** The cube size in the pack field, or in the title when the field is "je Stück" (a pack of unknown content, so the title is the only size there is). */
const isCubePack = (p: PreparedProduct): boolean => {
  if (isCubeSize(p.amount)) return true;
  return !!p.amount && !!parseAmount(p.amount)?.perPiece && isCubeSize(titleAmount(p.title));
};

/**
 * "1 Päckchen Hefe" is the bag of dry yeast (7 g, see src/unitConversion.ts), the aisle guard does not tell the two yeasts apart: a
 * title that names the fresh cube ("Frischbackhefe", "Würfelhefe", "Hefewürfel", "Frische Hefe", "Hefe frisch") is no match for it. The
 * whole folded title is read, as the marketing word "frisch" is no word of `p.words`. A cube size (42 g, or a multiple, in the amount
 * column or the title, also when the column says "je Stück": "Hefe", amount "42 g"; "Hefe 2x42g") counts as fresh too.
 */
export const freshYeastForPacket = (item: PreparedItem, p: PreparedProduct): boolean =>
  item.words.includes("hef") &&
  isPacketUnit(item.unit) &&
  (/(?:^|\s)frisch|wurfel/u.test(foldName(p.title)) || isCubePack(p));

/**
 * The aisle guard: the title's whole aisle is the item's, or one of them is "other". A foreign aisle of the title passes only when it
 * comes from flavour words alone (`FLAVOUR_WORDS`: "Tomatensauce Basilikum" reads as produce, without the herb it is cans). A product
 * word that moves the title ("Milch Schokolade", "Erdbeer Joghurt", "Tomaten Dose") makes another product and is rejected.
 */
export function aisleFits(item: PreparedItem, p: PreparedProduct): boolean {
  // A split spice compound ("Paprikapulver" read as "Paprika") is a spice, never fresh produce or a dish: "other" does not pass.
  if (item.spice) return p.aisle === "spices";
  if (item.aisle === "other" || p.aisle === "other" || p.aisle === item.aisle) return true;
  // Yeast sits in two aisles ("Hefe" dry, "Frischhefe" and the cube dairy) and the key joins them.
  if (item.words.includes("hef") && [item.aisle, p.aisle].every((a) => a === "dry" || a === "dairy")) return true;
  return p.core === "other" || p.core === item.aisle;
}

/**
 * A title word that is a veto word of the item's alias, or begins with one (a stem of 4 letters or more): another product. The title's
 * own words count, not only the kept ones: "haltbar" is a neutral word (dropped from `words`, "Haltbare Milch" is milk) but makes cocoa a drink.
 */
export function vetoed(item: PreparedItem, p: PreparedProduct): boolean {
  const veto = item.veto;
  if (!veto?.length) return false;
  const hit = (k: string): boolean => veto.some((v) => k === v || (v.length >= 4 && k.startsWith(v)));
  return p.words.some((w) => hit(w.key) || hit(canon(w.raw))) || p.rawKeys.some(hit);
}
