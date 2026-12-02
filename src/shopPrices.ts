// Prices of the shopping plan (issue #238, ADR 0012): a price-book row (PriceRow, price for its Amount) becomes a price for the
// amount the item needs (NeedPrice) when it is usable on a day (offers within from..until, app-only and brand settings).
// Pure functions, no Obsidian, no network, no clock: the day is always passed in. Used by src/shopPlan.ts.
// Tested in tests/shopPrices.test.ts.

import { parseDateInput } from "./dates";
import { EPS, cents } from "./money";
import { normalize } from "./ingredientWords";
import { estimatedGrams } from "./pieceWeights";
import { packsNeeded, parseAmount, priceForAmount, type Need, type PackPrice } from "./shopAmount";

export type PriceSource = "manual" | "receipt" | "flyer" | "retailer page";

/** One row of the price book: the price is for `amount`, not for what the list needs (see NeedPrice). */
export interface PriceRow {
  /** Generic item name as ingredientKey reads it, the same key as the shopping items. */
  item: string;
  /** Store id. */
  store: string;
  /** EUR for `amount`. */
  price: number;
  /** The Amount column: a pack ("500 g", "6") or loose goods ("per kg", "/kg", "je l"); empty: the price is for what the list needs. */
  amount?: string;
  brand?: string;
  /** Start of an offer (ISO date, YYYY-MM-DD). With from or until set the price is an offer; both empty: a regular price. */
  from?: string;
  /** Last day of an offer (ISO date). */
  until?: string;
  /** Day the price was seen (ISO date). */
  seen?: string;
  source?: PriceSource;
  /** Price only with the store's app. */
  appOnly?: boolean;
  label?: string;
  /** The retailer's product this price is for (a fetched price, src/fetchedRows.ts): the plan names it and offers "Not this product". */
  product?: string;
  /** A struck-through "statt" price of an offer, kept as a regular price (never a UVP): the plan says "earlier price". */
  earlier?: boolean;
  /** The deposit of one pack, on top of the price (shown, never compared; the plan multiplies it by the packs). */
  deposit?: number;
  /** Which need of the key this fetched row was matched for (`needTag`): a list can hold fresh and tinned "Tomaten" as two items. Absent: every need of the key. */
  need?: string;
  /** The cheapest usable candidate the user's choice passed over at this store (a total for the need): the plan says what the choice costs. */
  cheaper?: { product: string; price: number };
  /** The AI rated this product as a poor match (`ai-no`); it was taken because no other candidate was usable. */
  aiNo?: boolean;
  /** A copy of a general item's row for a more specific item: only used by a store that has no usable row of its own for the item. */
  fallback?: boolean;
}

/** The settings of the plan; the defaults are the ones of ADR 0012. */
export interface ShopSettings {
  /** Most stores of a plan in the mode "at most"; 1 to MAX_STORES. */
  maxStores: number;
  /** EUR for every visited store after the first. */
  perStoreCost: number;
  /** EUR per km; the one-way distance of a store is doubled. */
  perKm: number;
  /** "same": an item with a brand only takes prices of the same brand. */
  brand: "any" | "same";
  includeAppOnly: boolean;
  /** A regular price seen more than this many days ago is marked old. */
  oldAfterDays: number;
}

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  maxStores: 3,
  perStoreCost: 2,
  perKm: 0.3,
  brand: "any",
  includeAppOnly: true,
  oldAfterDays: 90,
};

/** Highest number of candidate stores that are tried as a set. */
export const MAX_STORES = 8;

const num = (v: unknown, def: number, min: number, max = Infinity): number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : def;

/** Settings with defaults; undefined, NaN and out-of-range values fall back to the default. */
export function resolveSettings(s: Partial<ShopSettings> = {}): ShopSettings {
  const d = DEFAULT_SHOP_SETTINGS;
  return {
    maxStores: Math.floor(num(s.maxStores, d.maxStores, 1, MAX_STORES)),
    perStoreCost: num(s.perStoreCost, d.perStoreCost, 0),
    perKm: num(s.perKm, d.perKm, 0),
    brand: s.brand === "same" ? "same" : "any",
    includeAppOnly: typeof s.includeAppOnly === "boolean" ? s.includeAppOnly : d.includeAppOnly,
    oldAfterDays: num(s.oldAfterDays, d.oldAfterDays, 0),
  };
}

/** One day number for dates: days since 1970-01-01 of a day as parseDateInput reads it; null for anything else. */
export function isoDay(s: string | undefined): number | null {
  const iso = s === undefined ? undefined : parseDateInput(s);
  if (!iso) return null;
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
}

/** Offer = a price with a start or an end. */
export const isOffer = (p: Pick<PriceRow, "from" | "until">): boolean => !!(p.from || p.until);

/** Regular prices never expire; an offer counts only from..until. A date that cannot be read makes the offer unusable. */
export function priceUsable(p: PriceRow, today: string): boolean {
  if (!isOffer(p)) return true;
  const now = isoDay(today);
  if (now === null) return false;
  if (p.from) {
    const f = isoDay(p.from);
    if (f === null || now < f) return false;
  }
  if (p.until) {
    const u = isoDay(p.until);
    if (u === null || now > u) return false;
  }
  return true;
}

/**
 * Old = seen more than oldAfterDays ago. A regular price ages from Seen; an offer with a start but no end ages like a regular price
 * (from Seen, else from its start); an offer with an end never ages. No readable day: not old.
 */
export function priceOld(p: PriceRow, today: string, oldAfterDays: number): boolean {
  if (p.until) return false;
  const since = isoDay(p.seen) ?? (p.from ? isoDay(p.from) : null);
  const now = isoDay(today);
  return since !== null && now !== null && now - since > oldAfterDays;
}

const brandWords = (s: string): string =>
  normalize(s.normalize("NFKC"))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** A name as words, folded: case, accents and punctuation do not count ("Ja!" and "ja" are the same; store names use it too). */
export const foldName = brandWords;

/** Same brand: equal word sequences after folding case, accents and punctuation ("Ja!" is "ja", but not "Ja! Natürlich"). */
export const sameBrand = (wanted: string, have: string): boolean => {
  const w = brandWords(wanted);
  return w !== "" && w === brandWords(have);
};

export interface PriceWish {
  key: string;
  /** The need comes from a container ("2 Dosen"): only pack prices fit it, never loose goods ("per kg"). */
  packOnly?: boolean;
  brand?: string;
  /** Needed amount; none: one pack (loose goods cannot be priced then). */
  amount?: number;
  unit?: string;
  /** Grams of the need (in g) that are pieces counted through typical piece weights: the price is an estimate. */
  estimatedPart?: number;
  /** The listed pieces inside `estimatedPart`: a price per piece gets the need back in pieces. */
  estimatedPieces?: number;
}

/** A usable price for what the item needs. */
export interface NeedPrice {
  row: PriceRow;
  /** EUR for the needed amount, rounded to cents. */
  price: number;
  offer: boolean;
  old: boolean;
  /** Whole packs the need takes, for a priced pack; undefined for loose goods, a row without amount or an item without amount. */
  packs?: number;
  /** Grams the need in pieces was estimated at (src/pieceWeights.ts), because the store only has prices by weight. */
  estimated?: number;
  /** A merged need priced per piece: the pieces actually priced, all of them estimated (the weight was turned into pieces). */
  pieces?: number;
}

/** Whole packs the item's need takes from a row with a pack amount; undefined otherwise. `need`: the amount the price was made for. */
export function packsForNeed(row: PriceRow, item: PriceWish, need?: Need): number | undefined {
  const text = row.amount?.trim();
  const pack = text ? parseAmount(text) : null;
  if (!pack || pack.loose || item.amount === undefined) return undefined;
  return packsNeeded(pack, need ?? { amount: item.amount, unit: item.unit }) ?? undefined;
}

/** A price for what the item needs, the grams it was estimated at and the amount it was made for (only with `estimate`, see priceNeed). */
export interface PricedNeed {
  price: number;
  estimated?: number;
  need?: Need;
  /** The pieces priced when a merged need of weight and pieces was priced per piece. */
  pieces?: number;
}

/**
 * A need of weight and listed pieces ("300 g Zwiebeln" + "2 Zwiebeln") against a price per piece: the weight becomes pieces through the
 * piece weight the merge used (rounded up), so a price per piece still counts.
 */
function inPieces(item: PriceWish, priced: PackPrice): PricedNeed | null {
  const { amount, estimatedPart: part, estimatedPieces: pieces } = item;
  if (item.unit !== "g" || amount === undefined || !part || !pieces) return null;
  const count = pieces + Math.ceil((amount - part) / (part / pieces) - 1e-9);
  const price = priceForAmount(priced, { amount: count });
  return price === null ? null : { price, estimated: amount, need: { amount: count }, pieces: count };
}

/**
 * EUR for what the item needs from a row, rounded to cents; null: no usable price (unreadable amount, spoon, pinch, unit mismatch).
 * With `estimate`, a need in pieces against a price by weight ("2 Zwiebeln" against "per kg" or a "2-kg-Netz") is priced through the
 * typical piece weight (src/pieceWeights.ts); without a weight for the item, or for a need from a container, there is no price.
 */
export function priceNeed(row: PriceRow, item: PriceWish, estimate = false): PricedNeed | null {
  if (!Number.isFinite(row.price) || row.price < 0) return null;
  const text = row.amount?.trim();
  if (!text) return { price: cents(row.price) };
  const pack = parseAmount(text);
  if (!pack || (pack.loose && item.packOnly)) return null;
  if (item.amount === undefined) return pack.loose ? null : { price: cents(row.price) };
  const priced: PackPrice = { ...pack, price: row.price };
  const direct = priceForAmount(priced, { amount: item.amount, unit: item.unit });
  if (direct !== null) {
    const total = item.estimatedPart && item.unit === "g" ? item.amount : undefined;
    return { price: direct, ...(total !== undefined ? { estimated: total } : {}) };
  }
  if (!estimate) return null;
  const grams = estimatedGrams(item);
  const price = grams === undefined ? null : priceForAmount(priced, { amount: grams, unit: "g" });
  return price === null || grams === undefined
    ? inPieces(item, priced)
    : { price, estimated: grams, need: { amount: grams, unit: "g" } };
}

/** EUR for what the item needs from a row, rounded to cents (no piece weights); null: no usable price. */
export const priceForNeed = (row: PriceRow, item: PriceWish): number | null => priceNeed(row, item)?.price ?? null;

/** Tells the items of one key apart: the unit of the need, and "!" for a need from a container. Unique among the items of a key. */
export const needTag = (item: Pick<PriceWish, "unit" | "packOnly">): string =>
  `${item.unit ?? ""}${item.packOnly ? "!" : ""}`;

/** The row is for this item: the same key, and when the row says which need it was matched for, that one. */
export const rowFits = (item: PriceWish, p: PriceRow): boolean =>
  p.item === item.key && (p.need === undefined || p.need === needTag(item));

function qualifies(item: PriceWish, p: PriceRow, s: ShopSettings, today: string): boolean {
  if (!rowFits(item, p) || (p.appOnly && !s.includeAppOnly) || !priceUsable(p, today)) return false;
  if (s.brand === "same" && item.brand && brandWords(item.brand) !== "") return sameBrand(item.brand, p.brand ?? "");
  return true;
}

/**
 * The cheapest usable price for the item's need per store id (first one wins on a tie); computed once per item. A store with no exact
 * price gets one through the piece weights (a need in pieces, prices by weight); a price that is already an estimate (a merged need of
 * weight and pieces against a weight price) is compared with the per-piece price of the same store, the cheaper one wins. A fallback row (a general item's price) only counts
 * for a store that has no usable row of its own, never through piece weights.
 */
export function usablePrices(
  item: PriceWish,
  rows: PriceRow[],
  s: ShopSettings,
  today: string,
): Map<string, NeedPrice> {
  const best = new Map<string, NeedPrice>();
  const take = (fallback: boolean, estimate: boolean) => {
    const own = new Set([...best].filter(([, v]) => fallback || v.estimated === undefined).map(([k]) => k));
    for (const row of rows) {
      if (
        !!row.fallback !== fallback ||
        ((fallback || estimate) && own.has(row.store)) ||
        !qualifies(item, row, s, today)
      )
        continue;
      const priced = priceNeed(row, item, estimate);
      if (priced === null) continue;
      const cur = best.get(row.store);
      if (!cur || priced.price < cur.price - EPS)
        best.set(row.store, {
          row,
          price: priced.price,
          offer: isOffer(row),
          old: priceOld(row, today, s.oldAfterDays),
          packs: packsForNeed(row, item, priced.need),
          ...(priced.estimated !== undefined ? { estimated: priced.estimated } : {}),
          ...(priced.pieces !== undefined ? { pieces: priced.pieces } : {}),
        });
    }
  };
  take(false, false);
  take(false, true);
  take(true, false);
  return best;
}
